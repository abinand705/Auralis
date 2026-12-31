import 'dart:io';

import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:open_filex/open_filex.dart';

import '../core/network/file_transfer.dart';
import '../core/network/ws_client.dart';
import '../core/storage/local_prefs.dart';
import '../core/theme/auralis_theme.dart';
import '../models/paired_pc.dart';
import '../widgets/glass_card.dart';

String _formatBytes(int bytes) {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  var size = bytes.toDouble();
  var idx = 0;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx += 1;
  }
  return '${size.toStringAsFixed(idx == 0 ? 0 : 1)} ${units[idx]}';
}

String _formatTimestamp(String iso) {
  final parsed = DateTime.tryParse(iso)?.toLocal();
  if (parsed == null) return '';
  final diff = DateTime.now().difference(parsed);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  return '${parsed.day}/${parsed.month} ${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
}

class HomeDropScreen extends StatefulWidget {
  const HomeDropScreen({
    super.key,
    required this.pairedPc,
    required this.wsStatus,
    required this.wsClient,
    required this.fileTransfer,
    required this.history,
    required this.receivingFileName,
    required this.receiveProgress,
    this.receiveProgressInfo,
    this.sharedPreparing = false,
    this.sharedUploading = false,
    this.sharedFileName = '',
    this.sharedFileCount = 0,
    this.sharedProgressInfo,
    this.onCancelShared,
    required this.onRecordHistory,
    required this.onClearHistory,
    required this.onOpenPair,
    required this.onUnpair,
  });

  final PairedPc? pairedPc;
  final WsConnectionStatus wsStatus;
  final AuralisWsClient wsClient;
  final FileTransferService fileTransfer;
  final List<TransferHistoryEntry> history;
  final String? receivingFileName;
  final double? receiveProgress;
  final TransferProgressInfo? receiveProgressInfo;
  final bool sharedPreparing;
  final bool sharedUploading;
  final String sharedFileName;
  final int sharedFileCount;
  final TransferProgressInfo? sharedProgressInfo;
  final VoidCallback? onCancelShared;
  final Future<void> Function(TransferHistoryEntry entry) onRecordHistory;
  final Future<void> Function() onClearHistory;
  final VoidCallback onOpenPair;
  final VoidCallback onUnpair;

  @override
  State<HomeDropScreen> createState() => _HomeDropScreenState();
}

class _HomeDropScreenState extends State<HomeDropScreen>
    with SingleTickerProviderStateMixin, AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;
  final TextEditingController _clipboardController = TextEditingController();
  final ImagePicker _imagePicker = ImagePicker();
  late final AnimationController _pulseController;
  CancelToken? _cancelToken;
  bool _isPreparing = false;
  int _preparingCount = 0;
  bool _uploading = false;
  bool _cancelQueue = false;
  bool _showClipboardBox = false;
  int _queueIndex = 0;
  int _queueTotal = 0;
  String _currentFileName = '';
  double _progress = 0.0;
  TransferProgressInfo? _uploadProgressInfo;
  String? _statusNote;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat(reverse: true);
  }

  Future<void> _pickAndSendFiles() async {
    final pc = widget.pairedPc;
    if (pc == null) {
      _showSnack('Pair with your PC first.');
      return;
    }

    HapticFeedback.lightImpact();
    final files = await FilePicker.pickFiles();
    if (files.isEmpty || !mounted) return;

    setState(() {
      _isPreparing = true;
      _preparingCount = files.length;
      _cancelQueue = false;
      _statusNote = null;
    });

    try {
      final valid = files
          .where((f) => f.path != null && f.path!.isNotEmpty)
          .map((f) => (file: File(f.path!), name: f.name))
          .toList();
      if (valid.isEmpty || _cancelQueue || !mounted) return;

      await _uploadQueue(valid);
    } finally {
      if (mounted && !_uploading) {
        setState(() {
          _isPreparing = false;
          _preparingCount = 0;
        });
      }
    }
  }

  Future<void> _snapAndSendPhoto() async {
    final pc = widget.pairedPc;
    if (pc == null) {
      _showSnack('Pair with your PC first.');
      return;
    }
    HapticFeedback.lightImpact();
    try {
      final photo = await _imagePicker.pickImage(
        source: ImageSource.camera,
        imageQuality: 92,
      );
      if (photo == null || photo.path.isEmpty || !mounted) return;

      setState(() {
        _isPreparing = true;
        _preparingCount = 1;
        _cancelQueue = false;
        _statusNote = null;
      });

      final name = photo.name.isNotEmpty
          ? photo.name
          : 'photo_${DateTime.now().millisecondsSinceEpoch}.jpg';
      await _uploadQueue([(file: File(photo.path), name: name)]);
    } catch (_) {
      _showSnack('Could not open camera.');
    } finally {
      if (mounted && !_uploading) {
        setState(() {
          _isPreparing = false;
          _preparingCount = 0;
        });
      }
    }
  }

  Future<void> _uploadQueue(
    List<({File file, String name})> items,
  ) async {
    final pc = widget.pairedPc;
    if (pc == null || items.isEmpty) return;

    setState(() {
      _isPreparing = true;
      _preparingCount = items.length;
      _uploading = true;
      _cancelQueue = false;
      _queueTotal = items.length;
      _queueIndex = 0;
      _progress = 0.0;
      _uploadProgressInfo = null;
      _statusNote = null;
    });

    var sentCount = 0;
    var failedCount = 0;
    String? summary;

    try {
      for (var i = 0; i < items.length; i++) {
        if (_cancelQueue || !mounted) break;

        final entry = items[i];
        final token = CancelToken();

        setState(() {
          _queueIndex = i + 1;
          _currentFileName = entry.name;
          _isPreparing = true;
          _progress = 0.0;
          _uploadProgressInfo = null;
          _cancelToken = token;
        });

        final uploadRes = await widget.fileTransfer.uploadFile(
          entry.file,
          pc,
          cancelToken: token,
          onProgress: (_, _) {},
          onProgressInfo: (info) {
            if (!mounted) return;
            setState(() {
              if (info.transferred > 0) {
                _isPreparing = false;
              }
              _progress = info.fraction;
              _uploadProgressInfo = info;
            });
          },
        );

        await widget.onRecordHistory(
          TransferHistoryEntry(
            id: '${DateTime.now().microsecondsSinceEpoch}_$i',
            fileName: entry.name,
            fileSize: uploadRes.fileSize,
            direction: 'sent',
            status: uploadRes.isSuccess ? 'completed' : 'failed',
            timestamp: DateTime.now().toIso8601String(),
            localPath: uploadRes.localPath,
          ),
        );

        if (uploadRes.isSuccess) {
          sentCount += 1;
        } else {
          failedCount += 1;
          if (uploadRes.status == UploadStatus.cancelled) {
            break;
          }
        }
      }

      summary = _cancelQueue
          ? 'Transfer cancelled ($sentCount of $_queueTotal sent)'
          : failedCount == 0
              ? 'Sent $sentCount ${sentCount == 1 ? "file" : "files"}'
              : 'Sent $sentCount, failed $failedCount';
    } finally {
      if (mounted) {
        setState(() {
          _isPreparing = false;
          _preparingCount = 0;
          _uploading = false;
          _cancelToken = null;
          _cancelQueue = false;
          _currentFileName = '';
          _queueIndex = 0;
          _queueTotal = 0;
          _progress = 0.0;
          _uploadProgressInfo = null;
          if (summary != null) {
            _statusNote = summary;
          }
        });
      }
    }
    if (mounted) {
      _showSnack(summary);
    }
  }

  void _cancelUpload() {
    HapticFeedback.lightImpact();
    setState(() {
      _cancelQueue = true;
      _isPreparing = false;
      _preparingCount = 0;
    });
    _cancelToken?.cancel('Cancelled by user');
  }

  void _sendClipboard() {
    final text = _clipboardController.text.trim();
    if (text.isEmpty) return;
    if (!widget.wsClient.isConnected) {
      _showSnack('Not connected to PC WebSocket.');
      return;
    }
    HapticFeedback.lightImpact();
    final ok = widget.wsClient.sendClipboard(text);
    if (ok) {
      _clipboardController.clear();
      _showSnack('Clipboard text sent to PC');
    } else {
      _showSnack('Failed to send clipboard text.');
    }
  }

  Future<void> _openHistoryFile(TransferHistoryEntry item) async {
    final path = item.localPath;
    if (path == null || path.isEmpty || !await File(path).exists()) {
      _showSnack('File not found on device.');
      return;
    }
    await OpenFilex.open(path);
  }

  Future<void> _confirmUnpair(String pcName) async {
    HapticFeedback.lightImpact();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Unpair from $pcName?'),
        content: const Text(
          'You will need to scan the QR code on your PC again to reconnect and transfer files.',
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: AuralisColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Unpair'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      widget.onUnpair();
    }
  }

  Future<void> _confirmClearHistory() async {
    HapticFeedback.lightImpact();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear transfer history?'),
        content: const Text(
          'This will remove all transfer records from your history list. Downloaded files on your device will not be deleted.',
        ),
        actions: [
          OutlinedButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: AuralisColors.danger,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Clear'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      await widget.onClearHistory();
      _showSnack('Transfer history cleared');
    }
  }

  void _showSnack(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  void dispose() {
    _pulseController.dispose();
    _cancelQueue = true;
    _cancelToken?.cancel();
    _clipboardController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final pc = widget.pairedPc;
    final connected =
        widget.wsStatus == WsConnectionStatus.connected && pc != null;
    final connecting =
        widget.wsStatus == WsConnectionStatus.connecting && pc != null;
    final pcLabel = widget.wsClient.verifiedPcName ?? pc?.pcName ?? '';

    final localBusy = _isPreparing || _uploading;
    final sharedBusy = widget.sharedPreparing || widget.sharedUploading;
    final isBusy = localBusy || sharedBusy;
    final showPreparing = localBusy ? _isPreparing : widget.sharedPreparing;
    final displayFileName =
        localBusy ? _currentFileName : widget.sharedFileName;
    final displayCount = localBusy
        ? (_queueTotal > 0 ? _queueTotal : _preparingCount)
        : widget.sharedFileCount;
    final displayProgressInfo =
        localBusy ? _uploadProgressInfo : widget.sharedProgressInfo;
    final displayProgress = localBusy
        ? _progress
        : (widget.sharedProgressInfo?.fraction ?? 0.0);

    final statusDotColor = connected
        ? AuralisColors.mint
        : connecting
            ? AuralisColors.warning
            : palette.mutedText;

    return AuralisAmbientBackdrop(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        body: SafeArea(
          bottom: false,
          child: ListView(
            physics: const BouncingScrollPhysics(
              parent: AlwaysScrollableScrollPhysics(),
            ),
            padding: const EdgeInsets.fromLTRB(
              18,
              12,
              18,
              AuralisTheme.bottomNavInset,
            ),
            children: [
              // Top Header: Wordmark + Connection Status Pill
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Auralis Link',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          pc != null ? pcLabel : 'Not paired yet',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  InkWell(
                    borderRadius: BorderRadius.circular(999),
                    onTap: () {
                      if (pc == null) {
                        HapticFeedback.lightImpact();
                        widget.onOpenPair();
                      } else {
                        _confirmUnpair(pcLabel);
                      }
                    },
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: connected
                            ? AuralisColors.mintSoft
                            : palette.subtleFill,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: connected
                              ? AuralisColors.mint.withValues(alpha: 0.35)
                              : palette.glassBorder,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          AnimatedBuilder(
                            animation: _pulseController,
                            builder: (_, _) {
                              final scale = connected
                                  ? 0.9 + (_pulseController.value * 0.25)
                                  : 1.0;
                              return Transform.scale(
                                scale: scale,
                                child: Container(
                                  width: 8,
                                  height: 8,
                                  decoration: BoxDecoration(
                                    color: statusDotColor,
                                    shape: BoxShape.circle,
                                    boxShadow: connected
                                        ? [
                                            BoxShadow(
                                              color: AuralisColors.mint
                                                  .withValues(alpha: 0.55),
                                              blurRadius: 6,
                                            ),
                                          ]
                                        : null,
                                  ),
                                ),
                              );
                            },
                          ),
                          const SizedBox(width: 7),
                          Text(
                            connected
                                ? 'Online'
                                : connecting
                                    ? 'Linking…'
                                    : pc == null
                                        ? 'Pair QR'
                                        : 'Offline',
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                              color: connected
                                  ? (isDark
                                      ? AuralisColors.mint
                                      : const Color(0xFF1A5B32))
                                  : palette.mutedText,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),

              // Hero Drop Zone Card
              GlassCard(
                padding: const EdgeInsets.all(20),
                color: isDark
                    ? const Color(0xCC131F19)
                    : const Color(0xE8F3FBF5),
                borderColor: AuralisColors.mint
                    .withValues(alpha: isDark ? 0.22 : 0.35),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: isBusy || pc == null ? null : _pickAndSendFiles,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            vertical: 26,
                            horizontal: 16,
                          ),
                          decoration: BoxDecoration(
                            color: AuralisColors.mintSoft,
                            borderRadius: BorderRadius.circular(20),
                            border: Border.all(
                              color: AuralisColors.mint.withValues(
                                alpha: isBusy || pc == null ? 0.12 : 0.32,
                              ),
                            ),
                          ),
                          child: Column(
                            children: [
                              Container(
                                width: 52,
                                height: 52,
                                decoration: BoxDecoration(
                                  color: isBusy || pc == null
                                      ? palette.subtleFill
                                      : AuralisColors.mint,
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(
                                  Icons.arrow_upward_rounded,
                                  size: 26,
                                  color: isBusy || pc == null
                                      ? palette.mutedText
                                      : AuralisColors.mintInk,
                                ),
                              ),
                              const SizedBox(height: 12),
                              Text(
                                'Pick & Send Files',
                                style: TextStyle(
                                  fontSize: 16.5,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: -0.2,
                                  color: isBusy || pc == null
                                      ? palette.mutedText
                                      : Theme.of(context)
                                          .textTheme
                                          .titleMedium
                                          ?.color,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                pc == null
                                    ? 'Tap Pair QR above to connect your PC'
                                    : 'Photos, videos, docs — straight over LAN',
                                textAlign: TextAlign.center,
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: _QuickChip(
                            icon: Icons.camera_alt_outlined,
                            label: 'Camera → PC',
                            enabled: !isBusy && pc != null,
                            onTap: _snapAndSendPhoto,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _QuickChip(
                            icon: Icons.content_paste_rounded,
                            label: 'Clipboard',
                            active: _showClipboardBox,
                            enabled: true,
                            onTap: () {
                              HapticFeedback.selectionClick();
                              setState(
                                () => _showClipboardBox = !_showClipboardBox,
                              );
                            },
                          ),
                        ),
                      ],
                    ),
                    if (_statusNote != null && !isBusy) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          const Icon(
                            Icons.check_circle_rounded,
                            size: 15,
                            color: AuralisColors.mint,
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              _statusNote!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),

              // Collapsible Clipboard Composer
              AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                child: _showClipboardBox
                    ? Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: GlassCard(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                'Send Clipboard Text',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 10),
                              TextField(
                                controller: _clipboardController,
                                maxLines: 3,
                                minLines: 1,
                                decoration: const InputDecoration(
                                  hintText: 'Paste text or link...',
                                ),
                              ),
                              const SizedBox(height: 10),
                              Align(
                                alignment: Alignment.centerRight,
                                child: FilledButton.icon(
                                  onPressed: connected ? _sendClipboard : null,
                                  icon:
                                      const Icon(Icons.send_rounded, size: 16),
                                  label: const Text('Send Text'),
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                    : const SizedBox.shrink(),
              ),

              // Live Transfer Card: Receiving (PC -> Phone)
              AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                child: widget.receivingFileName != null
                    ? Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: _TransferProgressCard(
                          title: 'Receiving from PC',
                          fileName: widget.receivingFileName!,
                          progress: (widget.receiveProgress ?? 0) > 0
                              ? widget.receiveProgress
                              : null,
                          readout: widget.receiveProgressInfo?.summaryLine ??
                              '${((widget.receiveProgress ?? 0) * 100).round()}%',
                        ),
                      )
                    : const SizedBox.shrink(),
              ),

              // Live Transfer Card: Preparing / Uploading (Phone -> PC)
              AnimatedSize(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                child: isBusy
                    ? Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: _TransferProgressCard(
                          title: showPreparing ? 'Preparing' : 'Sending to PC',
                          badgeText: localBusy && _queueTotal > 1
                              ? 'File $_queueIndex of $_queueTotal'
                              : null,
                          fileName: displayFileName,
                          progress: showPreparing
                              ? null
                              : (displayProgress > 0 ? displayProgress : null),
                          readout: showPreparing
                              ? (displayCount > 1
                                  ? 'Preparing $displayCount files...'
                                  : 'Preparing file(s) for transfer...')
                              : (displayProgressInfo?.summaryLine ??
                                  '${(displayProgress * 100).round()}%'),
                          onCancel: localBusy
                              ? _cancelUpload
                              : widget.onCancelShared,
                        ),
                      )
                    : const SizedBox.shrink(),
              ),

              const SizedBox(height: 14),

              // History Card
              GlassCard(
                padding: const EdgeInsets.fromLTRB(18, 16, 14, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Transfer History',
                            style: Theme.of(context).textTheme.titleMedium,
                          ),
                        ),
                        if (widget.history.isNotEmpty)
                          IconButton(
                            tooltip: 'Clear History',
                            onPressed: _confirmClearHistory,
                            icon: Icon(
                              Icons.delete_outline_rounded,
                              size: 20,
                              color: palette.mutedText,
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    if (widget.history.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 22),
                        child: Column(
                          children: [
                            Icon(
                              Icons.history_rounded,
                              size: 28,
                              color: palette.mutedText.withValues(alpha: 0.55),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              'No transfers yet.',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      )
                    else
                      ...List.generate(widget.history.length, (idx) {
                        final item = widget.history[idx];
                        final isSent = item.direction == 'sent';
                        final ok = item.status == 'completed';
                        final tint =
                            ok ? AuralisColors.mint : AuralisColors.danger;

                        return Column(
                          children: [
                            if (idx > 0)
                              Divider(
                                color: palette.divider,
                                height: 1,
                                indent: 50,
                              ),
                            InkWell(
                              borderRadius: BorderRadius.circular(14),
                              onTap: () => _openHistoryFile(item),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 10,
                                  horizontal: 4,
                                ),
                                child: Row(
                                  children: [
                                    Container(
                                      width: 36,
                                      height: 36,
                                      decoration: BoxDecoration(
                                        color: tint.withValues(alpha: 0.14),
                                        shape: BoxShape.circle,
                                      ),
                                      child: Icon(
                                        isSent
                                            ? Icons.arrow_upward_rounded
                                            : Icons.arrow_downward_rounded,
                                        size: 18,
                                        color: tint,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            item.fileName,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 13.5,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                          const SizedBox(height: 2),
                                          Text(
                                            '${_formatBytes(item.fileSize)} • ${_formatTimestamp(item.timestamp)}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: Theme.of(context)
                                                .textTheme
                                                .bodySmall,
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 9,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: tint.withValues(alpha: 0.14),
                                        borderRadius:
                                            BorderRadius.circular(999),
                                      ),
                                      child: Text(
                                        ok ? 'Completed' : 'Failed',
                                        style: TextStyle(
                                          color: tint,
                                          fontWeight: FontWeight.w700,
                                          fontSize: 11,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        );
                      }),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _QuickChip extends StatelessWidget {
  const _QuickChip({
    required this.icon,
    required this.label,
    required this.enabled,
    required this.onTap,
    this.active = false,
  });

  final IconData icon;
  final String label;
  final bool enabled;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final fg = active
        ? (isDark ? AuralisColors.mint : const Color(0xFF1A5B32))
        : enabled
            ? Theme.of(context).textTheme.bodyMedium?.color
            : palette.mutedText.withValues(alpha: 0.55);

    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: enabled ? onTap : null,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: active ? AuralisColors.mintSoft : palette.subtleFill,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(
              color: active
                  ? AuralisColors.mint.withValues(alpha: 0.35)
                  : palette.glassBorder,
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: fg),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w600,
                    color: fg,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TransferProgressCard extends StatelessWidget {
  const _TransferProgressCard({
    required this.title,
    required this.fileName,
    required this.progress,
    required this.readout,
    this.badgeText,
    this.onCancel,
  });

  final String title;
  final String fileName;
  final double? progress;
  final String readout;
  final String? badgeText;
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return GlassCard(
      padding: const EdgeInsets.all(16),
      borderColor: AuralisColors.mint.withValues(alpha: 0.28),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (badgeText != null)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: AuralisColors.mintSoft,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    badgeText!,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: isDark
                          ? AuralisColors.mint
                          : const Color(0xFF1A5B32),
                    ),
                  ),
                ),
            ],
          ),
          if (fileName.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              fileName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 7,
              backgroundColor: palette.subtleFill,
              valueColor: const AlwaysStoppedAnimation<Color>(
                AuralisColors.mint,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: Text(
                  readout,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 12,
                    color: palette.mutedText,
                  ),
                ),
              ),
              if (onCancel != null) ...[
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: onCancel,
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 6,
                    ),
                    minimumSize: const Size(0, 32),
                  ),
                  child: const Text('Cancel', style: TextStyle(fontSize: 12)),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

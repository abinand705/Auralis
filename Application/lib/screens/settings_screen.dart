import 'package:dio/dio.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/data/auralis_docs.dart';
import '../core/network/update_checker.dart';
import '../core/network/ws_client.dart';
import '../core/storage/local_prefs.dart';
import '../core/theme/auralis_theme.dart';
import '../models/paired_pc.dart';
import '../widgets/glass_card.dart';

const String _formConnectApiUrl = String.fromEnvironment(
  'FORMCONNECT_API_URL',
  defaultValue: 'https://formconnect.onrender.com',
);
const String _formConnectApiKey = String.fromEnvironment(
  'FORMCONNECT_API_KEY',
  defaultValue: 'fc_live_7b1ff13e1d9de8fd2b69da2ec85bfccf',
);
final RegExp _emailRegex = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({
    super.key,
    required this.pairedPc,
    required this.wsStatus,
    required this.preferences,
    required this.onUpdatePreferences,
    required this.onOpenPair,
    required this.onUnpair,
    required this.onClearHistory,
  });

  final PairedPc? pairedPc;
  final WsConnectionStatus wsStatus;
  final AppPreferences preferences;
  final Future<void> Function(AppPreferences next) onUpdatePreferences;
  final VoidCallback onOpenPair;
  final VoidCallback onUnpair;
  final Future<void> Function() onClearHistory;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen>
    with AutomaticKeepAliveClientMixin {
  @override
  bool get wantKeepAlive => true;
  final GlobalKey<FormState> _feedbackFormKey = GlobalKey<FormState>();
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _messageController = TextEditingController();
  final Dio _feedbackDio = Dio(
    BaseOptions(
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 20),
      sendTimeout: const Duration(seconds: 20),
    ),
  );

  String _appVersion = '1.1.0';
  bool _checkingUpdates = false;
  bool _sendingFeedback = false;
  String? _feedbackError;

  @override
  void initState() {
    super.initState();
    PackageInfo.fromPlatform().then((info) {
      if (mounted && info.version.isNotEmpty) {
        setState(() => _appVersion = info.version);
      }
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _messageController.dispose();
    _feedbackDio.close();
    super.dispose();
  }

  Future<void> _chooseFolder() async {
    HapticFeedback.lightImpact();
    try {
      final uri = await FilePicker.pickDirectory();
      final selected = uri == null
          ? ''
          : (uri.scheme == 'file' ? uri.toFilePath() : uri.toString()).trim();
      if (selected.isEmpty) return;
      await widget.onUpdatePreferences(
        widget.preferences.copyWith(receiveDir: selected),
      );
      _showSnack('Receive folder updated');
    } catch (_) {
      _showSnack('Could not pick folder.');
    }
  }

  Future<void> _resetFolder() async {
    HapticFeedback.lightImpact();
    await widget.onUpdatePreferences(
      widget.preferences.copyWith(clearReceiveDir: true),
    );
    _showSnack('Reset to default Auralis folder');
  }

  Future<void> _checkUpdates() async {
    HapticFeedback.lightImpact();
    setState(() => _checkingUpdates = true);
    try {
      final result = await UpdateChecker.checkForUpdates();
      if (!mounted) return;
      setState(() => _checkingUpdates = false);

      if (!result.hasUpdate) {
        _showSnack("You're on the latest version");
        return;
      }

      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('Update Available (${result.latestVersion})'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Installed: v${result.currentVersion}'),
                const SizedBox(height: 10),
                Text(
                  result.releaseNotes.isNotEmpty
                      ? result.releaseNotes
                      : 'A newer version of Auralis Link is available.',
                ),
              ],
            ),
          ),
          actions: [
            OutlinedButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Later'),
            ),
            FilledButton(
              onPressed: () async {
                Navigator.of(ctx).pop();
                final uri = Uri.tryParse(result.downloadUrl);
                if (uri != null) {
                  await launchUrl(uri, mode: LaunchMode.externalApplication);
                }
              },
              child: const Text('Update / Download APK'),
            ),
          ],
        ),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _checkingUpdates = false);
      _showSnack('Could not check for updates right now.');
    }
  }

  IconData _docIcon(String id) {
    switch (id) {
      case 'about':
        return Icons.info_outline_rounded;
      case 'how':
        return Icons.menu_book_rounded;
      case 'features':
        return Icons.layers_outlined;
      case 'data':
        return Icons.storage_rounded;
      case 'privacy':
        return Icons.privacy_tip_outlined;
      default:
        return Icons.description_outlined;
    }
  }

  void _showDocSheet(AuralisDocPage doc) {
    HapticFeedback.selectionClick();
    final palette = AuralisTheme.paletteOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: isDark ? const Color(0xFF121815) : Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.72,
        minChildSize: 0.45,
        maxChildSize: 0.92,
        builder: (_, scrollController) => Column(
          children: [
            const SizedBox(height: 10),
            Container(
              width: 38,
              height: 4,
              decoration: BoxDecoration(
                color: palette.mutedText.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(999),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 12, 12),
              child: Row(
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: const BoxDecoration(
                      color: AuralisColors.mintSoft,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(
                      _docIcon(doc.id),
                      size: 19,
                      color: AuralisColors.mint,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          doc.title,
                          style: Theme.of(ctx).textTheme.titleMedium,
                        ),
                        if (doc.effectiveDate != null)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: Text(
                              'Effective Date: ${doc.effectiveDate}',
                              style: Theme.of(ctx).textTheme.bodySmall,
                            ),
                          ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close_rounded),
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
                ],
              ),
            ),
            Divider(color: palette.divider, height: 1),
            Expanded(
              child: ListView(
                controller: scrollController,
                physics: const BouncingScrollPhysics(
                  parent: AlwaysScrollableScrollPhysics(),
                ),
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
                children: [
                  ...doc.blocks.map(
                    (block) => Padding(
                      padding: const EdgeInsets.only(bottom: 16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (block.heading != null) ...[
                            Text(
                              block.heading!,
                              style: const TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w700,
                                color: AuralisColors.mint,
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                          ...block.paragraphs.map(
                            (para) => Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: Text(
                                para,
                                style: const TextStyle(
                                  fontSize: 13.5,
                                  height: 1.5,
                                ),
                              ),
                            ),
                          ),
                          ...block.bullets.map(
                            (bullet) => Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Padding(
                                    padding: EdgeInsets.only(top: 7, right: 10),
                                    child: CircleAvatar(
                                      radius: 2.6,
                                      backgroundColor: AuralisColors.mint,
                                    ),
                                  ),
                                  Expanded(
                                    child: Text(
                                      bullet,
                                      style: const TextStyle(
                                        fontSize: 13.5,
                                        height: 1.45,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          ...List.generate(block.numbered.length, (i) {
                            final item = block.numbered[i];
                            return Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    width: 22,
                                    height: 22,
                                    margin: const EdgeInsets.only(
                                      top: 1,
                                      right: 10,
                                    ),
                                    decoration: const BoxDecoration(
                                      color: AuralisColors.mintSoft,
                                      shape: BoxShape.circle,
                                    ),
                                    alignment: Alignment.center,
                                    child: Text(
                                      '${i + 1}',
                                      style: const TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: AuralisColors.mint,
                                      ),
                                    ),
                                  ),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          item.title,
                                          style: const TextStyle(
                                            fontSize: 13.5,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        const SizedBox(height: 3),
                                        Text(
                                          item.body,
                                          style: TextStyle(
                                            fontSize: 13,
                                            height: 1.48,
                                            color: palette.mutedText,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          }),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
              child: SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text('Close'),
                ),
              ),
            ),
          ],
        ),
      ),
    );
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

  Future<void> _sendFeedback() async {
    FocusScope.of(context).unfocus();
    setState(() => _feedbackError = null);

    if (!(_feedbackFormKey.currentState?.validate() ?? false)) {
      return;
    }

    if (_formConnectApiKey.isEmpty) {
      setState(() {
        _feedbackError = 'Feedback endpoint is not configured.';
      });
      return;
    }

    HapticFeedback.lightImpact();
    final baseUrl = _formConnectApiUrl.replaceAll(RegExp(r'/+$'), '');
    setState(() => _sendingFeedback = true);
    try {
      final response = await _feedbackDio.post<dynamic>(
        '$baseUrl/api/submit',
        options: Options(
          headers: const {'Content-Type': 'application/json'},
        ),
        data: {
          'apiKey': _formConnectApiKey,
          'data': {
            'name': _nameController.text.trim(),
            'email': _emailController.text.trim(),
            'category': 'General Feedback',
            'message': _messageController.text.trim(),
            'appVersion': _appVersion,
            'platform': 'Android (Auralis Link)',
          },
        },
      );

      final code = response.statusCode ?? 0;
      if (code < 200 || code >= 300) {
        throw Exception('Submission failed (HTTP $code). Please try again.');
      }

      if (!mounted) return;
      _nameController.clear();
      _emailController.clear();
      _messageController.clear();
      _feedbackFormKey.currentState?.reset();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Feedback sent ✓',
            style: TextStyle(
              color: AuralisColors.mintInk,
              fontWeight: FontWeight.w700,
            ),
          ),
          backgroundColor: AuralisColors.mint,
        ),
      );
    } on DioException catch (e) {
      if (!mounted) return;
      String message;
      final data = e.response?.data;
      if (data is Map && (data['error'] ?? data['message']) != null) {
        message = '${data['error'] ?? data['message']}';
      } else if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout) {
        message =
            'No internet connection or server unreachable. Please try again.';
      } else if (e.response?.statusCode != null) {
        message = 'Submission failed (HTTP ${e.response!.statusCode}).';
      } else {
        message = 'Could not send feedback right now. Please try again.';
      }
      setState(() => _feedbackError = message);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _feedbackError = e.toString().replaceFirst('Exception: ', '');
      });
    } finally {
      if (mounted) {
        setState(() => _sendingFeedback = false);
      }
    }
  }

  void _showSnack(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final pc = widget.pairedPc;
    final prefs = widget.preferences;
    final palette = AuralisTheme.paletteOf(context);
    final connected =
        widget.wsStatus == WsConnectionStatus.connected && pc != null;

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
              Text(
                'Settings',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 16),

              // Paired Device
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            color: connected
                                ? AuralisColors.mintSoft
                                : palette.subtleFill,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            Icons.laptop_windows_rounded,
                            size: 20,
                            color: connected
                                ? AuralisColors.mint
                                : palette.mutedText,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Paired Device',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 2),
                              Text(
                                pc != null
                                    ? '${pc.pcName} • ${connected ? "Connected" : "Disconnected"}'
                                    : 'No PC paired',
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        FilledButton.icon(
                          onPressed: () {
                            HapticFeedback.lightImpact();
                            widget.onOpenPair();
                          },
                          icon: const Icon(Icons.qr_code_scanner_rounded,
                              size: 18),
                          label: const Text('Re-scan QR'),
                        ),
                        OutlinedButton(
                          onPressed: pc == null
                              ? null
                              : () => _confirmUnpair(pc.pcName),
                          child: const Text('Unpair'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // Storage
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Storage',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      prefs.receiveDir ?? 'App Storage / Auralis (default)',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        OutlinedButton.icon(
                          onPressed: _chooseFolder,
                          icon: const Icon(Icons.folder_open_rounded, size: 18),
                          label: const Text('Choose Folder'),
                        ),
                        if (prefs.receiveDir != null)
                          TextButton(
                            onPressed: _resetFolder,
                            child: const Text('Reset to Default'),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // Preferences
              GlassCard(
                padding: const EdgeInsets.fromLTRB(0, 16, 0, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: Text(
                        'Preferences',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    const SizedBox(height: 4),
                    SwitchListTile(
                      title: const Text('Auto-connect on Wi-Fi'),
                      value: prefs.autoConnectWifi,
                      onChanged: (val) => widget.onUpdatePreferences(
                        prefs.copyWith(autoConnectWifi: val),
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    SwitchListTile(
                      title: const Text('Auto-open received links'),
                      value: prefs.autoOpenLinks,
                      onChanged: (val) => widget.onUpdatePreferences(
                        prefs.copyWith(autoOpenLinks: val),
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    SwitchListTile(
                      title: const Text('Share battery status to PC notch'),
                      value: prefs.shareBattery,
                      onChanged: (val) => widget.onUpdatePreferences(
                        prefs.copyWith(shareBattery: val),
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    SwitchListTile(
                      title: const Text('Keep screen awake during transfers'),
                      value: prefs.keepScreenAwake,
                      onChanged: (val) => widget.onUpdatePreferences(
                        prefs.copyWith(keepScreenAwake: val),
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(18, 12, 18, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Theme',
                            style: TextStyle(fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 10),
                          SizedBox(
                            width: double.infinity,
                            child: SegmentedButton<String>(
                              showSelectedIcon: false,
                              segments: const [
                                ButtonSegment(
                                  value: 'system',
                                  label: Text('System'),
                                ),
                                ButtonSegment(
                                  value: 'light',
                                  label: Text('Light'),
                                ),
                                ButtonSegment(
                                  value: 'dark',
                                  label: Text('Dark'),
                                ),
                              ],
                              selected: {prefs.themeMode},
                              onSelectionChanged: (selection) {
                                HapticFeedback.selectionClick();
                                widget.onUpdatePreferences(
                                  prefs.copyWith(themeMode: selection.first),
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // About & Legal
              GlassCard(
                padding: const EdgeInsets.fromLTRB(0, 16, 0, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                      child: Text(
                        'About & Legal',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    const SizedBox(height: 4),
                    ListTile(
                      leading: const Icon(Icons.info_outline_rounded),
                      title: const Text('App Version'),
                      trailing: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: AuralisColors.mintSoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          'v$_appVersion',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: AuralisColors.mint,
                          ),
                        ),
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    ListTile(
                      leading: _checkingUpdates
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: AuralisColors.mint,
                              ),
                            )
                          : const Icon(Icons.system_update_rounded),
                      title: const Text('Check for Updates'),
                      onTap: _checkingUpdates ? null : _checkUpdates,
                    ),
                    ...kAuralisDocs.map(
                      (doc) => Column(
                        children: [
                          Divider(
                            color: palette.divider,
                            indent: 18,
                            endIndent: 18,
                          ),
                          ListTile(
                            leading: Icon(_docIcon(doc.id)),
                            title: Text(doc.listLabel),
                            trailing: Icon(
                              Icons.chevron_right_rounded,
                              size: 20,
                              color: palette.mutedText,
                            ),
                            onTap: () => _showDocSheet(doc),
                          ),
                        ],
                      ),
                    ),
                    Divider(color: palette.divider, indent: 18, endIndent: 18),
                    ListTile(
                      leading: const Icon(
                        Icons.delete_outline_rounded,
                        color: AuralisColors.danger,
                      ),
                      title: const Text(
                        'Clear Transfer History',
                        style: TextStyle(color: AuralisColors.danger),
                      ),
                      onTap: _confirmClearHistory,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // Contact & Feedback
              GlassCard(
                padding: const EdgeInsets.all(18),
                child: Form(
                  key: _feedbackFormKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        'Contact & Feedback',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Report a bug, suggest a feature, or share your thoughts.',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: _nameController,
                        textInputAction: TextInputAction.next,
                        enabled: !_sendingFeedback,
                        decoration: const InputDecoration(
                          labelText: 'Name *',
                          hintText: 'Your name',
                        ),
                        validator: (value) {
                          if (value == null || value.trim().isEmpty) {
                            return 'Name is required';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.next,
                        enabled: !_sendingFeedback,
                        decoration: const InputDecoration(
                          labelText: 'Email *',
                          hintText: 'you@example.com',
                        ),
                        validator: (value) {
                          final trimmed = value?.trim() ?? '';
                          if (trimmed.isEmpty ||
                              !_emailRegex.hasMatch(trimmed)) {
                            return 'Enter a valid email address';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _messageController,
                        minLines: 3,
                        maxLines: 5,
                        enabled: !_sendingFeedback,
                        decoration: const InputDecoration(
                          labelText: 'Message *',
                          alignLabelWithHint: true,
                          hintText: 'Describe the issue or idea...',
                        ),
                        validator: (value) {
                          if (value == null || value.trim().isEmpty) {
                            return 'Message is required';
                          }
                          return null;
                        },
                      ),
                      if (_feedbackError != null) ...[
                        const SizedBox(height: 10),
                        Text(
                          _feedbackError!,
                          style: const TextStyle(
                            color: AuralisColors.danger,
                            fontSize: 13,
                          ),
                        ),
                      ],
                      const SizedBox(height: 14),
                      FilledButton.icon(
                        onPressed: _sendingFeedback ? null : _sendFeedback,
                        icon: _sendingFeedback
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.send_rounded, size: 18),
                        label: Text(
                          _sendingFeedback ? 'Sending...' : 'Send Feedback',
                        ),
                      ),
                    ],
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

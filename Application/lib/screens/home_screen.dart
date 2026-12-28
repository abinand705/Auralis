import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:open_filex/open_filex.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/transfer_item.dart';
import '../services/auralis_client.dart';
import '../theme/auralis_theme.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.client,
    required this.onUnpaired,
  });

  final AuralisClient client;
  final VoidCallback onUnpaired;

  Future<void> _pickAndSendFiles(BuildContext context, {bool photosOnly = false}) async {
    final files = await FilePicker.pickFiles(
      type: photosOnly ? FileType.image : FileType.any,
    );
    if (files.isEmpty) return;

    var okCount = 0;
    for (final picked in files) {
      final path = picked.path;
      if (path == null) continue;
      final ok = await client.sendFile(
        path,
        displayName: picked.name,
        isPhoto: photosOnly,
      );
      if (ok) okCount++;
    }

    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          okCount > 0
              ? 'Sent $okCount ${okCount == 1 ? 'item' : 'items'} to PC ✓'
              : 'Could not reach PC — check Wi-Fi connection.',
        ),
      ),
    );
  }

  Future<void> _sendClipboard(BuildContext context) async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = (data?.text ?? '').trim();
    if (!context.mounted) return;

    if (text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Clipboard is empty.')),
      );
      return;
    }

    final ok = await client.sendText(text);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          ok ? 'Clipboard sent to PC ✓' : 'Could not send — PC is offline.',
        ),
      ),
    );
  }

  Future<void> _openLinkSheet(BuildContext context) async {
    final controller = TextEditingController();
    final url = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AuralisColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
        side: BorderSide(color: AuralisColors.border),
      ),
      builder: (ctx) {
        return Padding(
          padding: EdgeInsets.fromLTRB(
            22,
            20,
            22,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 38,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white24,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 18),
              const Text(
                'Open Link on PC',
                style: TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                  color: AuralisColors.textPrimary,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Paste a URL to open it in your PC\'s default browser.',
                style: TextStyle(
                  fontSize: 13,
                  color: AuralisColors.textMuted,
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: controller,
                autofocus: true,
                keyboardType: TextInputType.url,
                decoration: const InputDecoration(
                  hintText: 'https://example.com',
                  prefixIcon: Icon(LucideIcons.link2, size: 18),
                ),
              ),
              const SizedBox(height: 18),
              FilledButton(
                onPressed: () {
                  final raw = controller.text.trim();
                  if (raw.isEmpty) return;
                  final normalized =
                      raw.startsWith('http://') || raw.startsWith('https://')
                          ? raw
                          : 'https://$raw';
                  Navigator.of(ctx).pop(normalized);
                },
                style: FilledButton.styleFrom(
                  backgroundColor: AuralisColors.mint,
                  foregroundColor: AuralisColors.mintInk,
                  minimumSize: const Size.fromHeight(50),
                  shape: const StadiumBorder(),
                ),
                child: const Text(
                  'Send & Open on PC',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                ),
              ),
            ],
          ),
        );
      },
    );
    controller.dispose();

    if (url == null || !context.mounted) return;
    final ok = await client.sendText(url);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          ok ? 'Link sent to PC ✓' : 'Could not reach PC.',
        ),
      ),
    );
  }

  Future<void> _confirmUnpair(BuildContext context) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AuralisColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: const BorderSide(color: AuralisColors.border),
        ),
        title: const Text('Unpair PC?'),
        content: const Text(
          'You can re-pair anytime by scanning the QR code in Auralis Settings.',
          style: TextStyle(color: AuralisColors.textMuted),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel', style: TextStyle(color: AuralisColors.textMuted)),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: AuralisColors.error,
              foregroundColor: Colors.white,
            ),
            child: const Text('Unpair'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      await client.unpair();
      onUnpaired();
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: client,
      builder: (context, _) {
        final pc = client.pairedPc;
        final status = client.status;
        final statusColor = status == ConnectionStateStatus.connected
            ? AuralisColors.mint
            : status == ConnectionStateStatus.connecting
                ? const Color(0xFFF5B041)
                : AuralisColors.error;
        final statusLabel = status == ConnectionStateStatus.connected
            ? 'Connected'
            : status == ConnectionStateStatus.connecting
                ? 'Connecting…'
                : 'Offline';

        return Scaffold(
          body: Container(
            decoration: const BoxDecoration(
              gradient: RadialGradient(
                center: Alignment(-0.4, -0.85),
                radius: 1.15,
                colors: [Color(0xFF1B2B22), AuralisColors.background],
              ),
            ),
            child: SafeArea(
              child: CustomScrollView(
                slivers: [
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
                    sliver: SliverList(
                      delegate: SliverChildListDelegate([
                        // Top Brand Row
                        Row(
                          children: [
                            const Text(
                              'Auralis Link',
                              style: TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -0.5,
                                color: AuralisColors.textPrimary,
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              width: 7,
                              height: 7,
                              decoration: const BoxDecoration(
                                color: AuralisColors.mint,
                                shape: BoxShape.circle,
                              ),
                            ),
                            const Spacer(),
                            PopupMenuButton<String>(
                              color: AuralisColors.surfaceElevated,
                              icon: const Icon(
                                LucideIcons.ellipsisVertical,
                                color: AuralisColors.textMuted,
                              ),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(16),
                                side: const BorderSide(color: AuralisColors.border),
                              ),
                              onSelected: (value) {
                                if (value == 'reconnect') {
                                  client.reconnectNow();
                                } else if (value == 'unpair') {
                                  _confirmUnpair(context);
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                  value: 'reconnect',
                                  child: Text('Reconnect'),
                                ),
                                PopupMenuItem(
                                  value: 'unpair',
                                  child: Text(
                                    'Unpair PC',
                                    style: TextStyle(color: AuralisColors.error),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),

                        // Connection Status Card
                        GestureDetector(
                          onTap: () {
                            if (status != ConnectionStateStatus.connected) {
                              client.reconnectNow();
                            }
                          },
                          child: Container(
                            padding: const EdgeInsets.all(18),
                            decoration: AuralisTheme.glassCard(
                              radius: 22,
                              borderColor: status == ConnectionStateStatus.connected
                                  ? AuralisColors.mint.withValues(alpha: 0.32)
                                  : AuralisColors.border,
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 46,
                                  height: 46,
                                  decoration: BoxDecoration(
                                    color: statusColor.withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(15),
                                  ),
                                  child: Icon(
                                    LucideIcons.monitor,
                                    color: statusColor,
                                    size: 22,
                                  ),
                                ),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        pc?.pcName ?? 'Unpaired PC',
                                        style: const TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w600,
                                          color: AuralisColors.textPrimary,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        pc != null ? '${pc.host}:${pc.port}' : '—',
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          color: AuralisColors.textMuted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 11,
                                    vertical: 6,
                                  ),
                                  decoration: BoxDecoration(
                                    color: statusColor.withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(99),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      Container(
                                        width: 7,
                                        height: 7,
                                        decoration: BoxDecoration(
                                          color: statusColor,
                                          shape: BoxShape.circle,
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Text(
                                        statusLabel,
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: statusColor,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(height: 20),

                        // Quick Actions Grid (2x2)
                        const Text(
                          'Quick Actions',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AuralisColors.textMuted,
                            letterSpacing: 0.2,
                          ),
                        ),
                        const SizedBox(height: 10),
                        GridView.count(
                          crossAxisCount: 2,
                          crossAxisSpacing: 12,
                          mainAxisSpacing: 12,
                          childAspectRatio: 1.32,
                          shrinkWrap: true,
                          physics: const NeverScrollableScrollPhysics(),
                          children: [
                            _ActionCard(
                              icon: LucideIcons.fileUp,
                              title: 'Send File',
                              subtitle: 'Any document or archive',
                              onTap: () => _pickAndSendFiles(context),
                            ),
                            _ActionCard(
                              icon: LucideIcons.clipboardPaste,
                              title: 'Send Clipboard',
                              subtitle: 'Copied text or link',
                              onTap: () => _sendClipboard(context),
                            ),
                            _ActionCard(
                              icon: LucideIcons.image,
                              title: 'Send Photo',
                              subtitle: 'Quick gallery picker',
                              onTap: () => _pickAndSendFiles(context, photosOnly: true),
                            ),
                            _ActionCard(
                              icon: LucideIcons.externalLink,
                              title: 'Open Link on PC',
                              subtitle: 'Launch in browser',
                              onTap: () => _openLinkSheet(context),
                            ),
                          ],
                        ),
                        const SizedBox(height: 24),

                        // Recent Transfers Feed
                        const Text(
                          'Recent Transfers',
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AuralisColors.textMuted,
                            letterSpacing: 0.2,
                          ),
                        ),
                        const SizedBox(height: 10),
                        if (client.transfers.isEmpty)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 20,
                              vertical: 34,
                            ),
                            decoration: AuralisTheme.glassCard(radius: 22),
                            child: const Column(
                              children: [
                                Icon(
                                  LucideIcons.arrowLeftRight,
                                  color: AuralisColors.textMuted,
                                  size: 26,
                                ),
                                SizedBox(height: 10),
                                Text(
                                  'No transfers yet',
                                  style: TextStyle(
                                    color: AuralisColors.textPrimary,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                SizedBox(height: 4),
                                Text(
                                  'Drop a file on your PC notch or pick one above.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    color: AuralisColors.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          )
                        else
                          ...client.transfers.map(
                            (item) => Padding(
                              padding: const EdgeInsets.only(bottom: 10),
                              child: _TransferRow(item: item),
                            ),
                          ),
                      ]),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _ActionCard extends StatelessWidget {
  const _ActionCard({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(22),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: AuralisTheme.glassCard(radius: 22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: AuralisColors.mint.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: AuralisColors.mint, size: 19),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AuralisColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: AuralisColors.textMuted,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TransferRow extends StatelessWidget {
  const _TransferRow({required this.item});

  final TransferItem item;

  Future<void> _handleTap(BuildContext context) async {
    if (item.status != TransferStatus.completed) return;

    if (item.localPath != null &&
        (item.kind == TransferKind.file || item.kind == TransferKind.photo)) {
      await OpenFilex.open(item.localPath!);
      return;
    }

    final raw = item.rawText;
    if (raw == null || raw.isEmpty) return;

    if (item.kind == TransferKind.link) {
      final uri = Uri.tryParse(raw);
      if (uri != null) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
      return;
    }

    await Clipboard.setData(ClipboardData(text: raw));
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Copied to clipboard')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isSent = item.direction == TransferDirection.sent;
    final dirIcon = isSent ? LucideIcons.arrowUpRight : LucideIcons.arrowDownLeft;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => _handleTap(context),
        borderRadius: BorderRadius.circular(20),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: AuralisTheme.glassCard(radius: 20),
          child: Column(
            children: [
              Row(
                children: [
                  Container(
                    width: 36,
                    height: 36,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.06),
                      borderRadius: BorderRadius.circular(11),
                    ),
                    child: Icon(
                      dirIcon,
                      size: 17,
                      color: isSent
                          ? AuralisColors.mint
                          : const Color(0xFF8CC5F8),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 13.5,
                            fontWeight: FontWeight.w600,
                            color: AuralisColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          [
                            if (item.subtitle != null) item.subtitle!,
                            if (item.formattedSize.isNotEmpty) item.formattedSize,
                          ].join(' • '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 11.5,
                            color: AuralisColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (item.status == TransferStatus.completed)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AuralisColors.mint.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(
                        isSent ? 'Sent ✓' : 'Received ✓',
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AuralisColors.mint,
                        ),
                      ),
                    )
                  else if (item.status == TransferStatus.failed)
                    const Icon(
                      LucideIcons.circleAlert,
                      size: 18,
                      color: AuralisColors.error,
                    )
                  else
                    Text(
                      '${(item.progress * 100).round()}%',
                      style: const TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: AuralisColors.mint,
                      ),
                    ),
                ],
              ),
              if (item.status == TransferStatus.inProgress) ...[
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(99),
                  child: LinearProgressIndicator(
                    value: item.progress > 0 ? item.progress : null,
                    minHeight: 4,
                    backgroundColor: Colors.white12,
                    valueColor: const AlwaysStoppedAnimation(AuralisColors.mint),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

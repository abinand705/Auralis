import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../models/paired_pc.dart';
import '../services/auralis_client.dart';
import '../theme/auralis_theme.dart';

class PairingScreen extends StatefulWidget {
  const PairingScreen({
    super.key,
    required this.client,
    required this.onPaired,
  });

  final AuralisClient client;
  final VoidCallback onPaired;

  @override
  State<PairingScreen> createState() => _PairingScreenState();
}

class _PairingScreenState extends State<PairingScreen> {
  bool _verifying = false;

  Future<void> _completePairing(PairedPc pc) async {
    if (_verifying) return;
    setState(() => _verifying = true);

    final reachable = await widget.client.verifyReachable(pc);
    await widget.client.pair(pc);

    if (!mounted) return;
    setState(() => _verifying = false);

    if (!reachable) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Paired ${pc.pcName} (PC appears offline — will auto-reconnect on Wi-Fi).',
          ),
        ),
      );
    }

    widget.onPaired();
  }

  Future<void> _openQrScanner() async {
    final scanned = await Navigator.of(context).push<PairedPc>(
      MaterialPageRoute(builder: (_) => const _QrScannerView()),
    );
    if (scanned != null) {
      await _completePairing(scanned);
    }
  }

  Future<void> _openManualIpSheet() async {
    final nameController = TextEditingController(text: 'My Windows PC');
    final hostController = TextEditingController();
    final portController = TextEditingController(text: '53318');
    final tokenController = TextEditingController();

    final result = await showModalBottomSheet<PairedPc>(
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
                'Enter PC IP Manually',
                style: TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.w700,
                  color: AuralisColors.textPrimary,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'Find your PC address in Auralis Settings → Phone Drop Zone.',
                style: TextStyle(
                  fontSize: 13,
                  color: AuralisColors.textMuted,
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: nameController,
                decoration: const InputDecoration(labelText: 'PC Name'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: TextField(
                      controller: hostController,
                      keyboardType: TextInputType.url,
                      decoration: const InputDecoration(
                        labelText: 'IP Address',
                        hintText: '192.168.1.42',
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 1,
                    child: TextField(
                      controller: portController,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Port'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: tokenController,
                decoration: const InputDecoration(
                  labelText: 'Pairing Token (optional)',
                ),
              ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: () {
                  final host = hostController.text.trim();
                  if (host.isEmpty) return;
                  final port = int.tryParse(portController.text.trim()) ?? 53318;
                  Navigator.of(ctx).pop(
                    PairedPc(
                      pcName: nameController.text.trim().isEmpty
                          ? host
                          : nameController.text.trim(),
                      host: host,
                      port: port.clamp(1, 65535),
                      token: tokenController.text.trim(),
                    ),
                  );
                },
                style: FilledButton.styleFrom(
                  backgroundColor: AuralisColors.mint,
                  foregroundColor: AuralisColors.mintInk,
                  minimumSize: const Size.fromHeight(50),
                  shape: const StadiumBorder(),
                ),
                child: const Text(
                  'Connect PC',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                ),
              ),
            ],
          ),
        );
      },
    );

    nameController.dispose();
    hostController.dispose();
    portController.dispose();
    tokenController.dispose();

    if (result != null) {
      await _completePairing(result);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: RadialGradient(
            center: Alignment(0, -0.7),
            radius: 1.1,
            colors: [Color(0xFF1B2B22), AuralisColors.background],
          ),
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 28),
            child: Column(
              children: [
                const Spacer(),
                Container(
                  width: 82,
                  height: 82,
                  decoration: AuralisTheme.glassCard(
                    radius: 26,
                    color: AuralisColors.mint.withValues(alpha: 0.14),
                    borderColor: AuralisColors.mint.withValues(alpha: 0.35),
                  ),
                  child: const Icon(
                    LucideIcons.sparkles,
                    size: 36,
                    color: AuralisColors.mint,
                  ),
                ),
                const SizedBox(height: 26),
                const Text(
                  'Auralis Link',
                  style: TextStyle(
                    fontSize: 30,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.8,
                    color: AuralisColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 10),
                const Text(
                  'Connect to your Windows PC over local Wi-Fi.\nZero cloud, zero accounts.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14.5,
                    height: 1.5,
                    color: AuralisColors.textMuted,
                  ),
                ),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: AuralisTheme.glassCard(radius: 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      FilledButton.icon(
                        onPressed: _verifying ? null : _openQrScanner,
                        icon: _verifying
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2.2,
                                  color: AuralisColors.mintInk,
                                ),
                              )
                            : const Icon(LucideIcons.qrCode, size: 20),
                        label: Text(
                          _verifying ? 'Connecting…' : 'Scan Pairing QR',
                          style: const TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        style: FilledButton.styleFrom(
                          backgroundColor: AuralisColors.mint,
                          foregroundColor: AuralisColors.mintInk,
                          minimumSize: const Size.fromHeight(54),
                          shape: const StadiumBorder(),
                        ),
                      ),
                      const SizedBox(height: 10),
                      TextButton(
                        onPressed: _verifying ? null : _openManualIpSheet,
                        child: const Text(
                          'Enter IP Manually',
                          style: TextStyle(
                            color: AuralisColors.textMuted,
                            fontWeight: FontWeight.w600,
                            fontSize: 13.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Open Auralis Settings → Phone Drop Zone on your PC',
                  style: TextStyle(
                    fontSize: 12,
                    color: AuralisColors.textMuted,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _QrScannerView extends StatefulWidget {
  const _QrScannerView();

  @override
  State<_QrScannerView> createState() => _QrScannerViewState();
}

class _QrScannerViewState extends State<_QrScannerView> {
  final MobileScannerController _controller = MobileScannerController();
  bool _handled = false;
  String? _errorText;

  void _onDetect(BarcodeCapture capture) {
    if (_handled) return;
    for (final barcode in capture.barcodes) {
      final raw = barcode.rawValue;
      if (raw == null || raw.isEmpty) continue;
      final pc = PairedPc.tryParseQr(raw);
      if (pc != null) {
        _handled = true;
        Navigator.of(context).pop(pc);
        return;
      }
      setState(() {
        _errorText = 'Not a valid Auralis pairing QR code.';
      });
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          MobileScanner(
            controller: _controller,
            onDetect: _onDetect,
          ),
          // Framing reticle
          Center(
            child: Container(
              width: 248,
              height: 248,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(28),
                border: Border.all(
                  color: AuralisColors.mint,
                  width: 2.5,
                ),
                boxShadow: [
                  BoxShadow(
                    color: AuralisColors.mint.withValues(alpha: 0.25),
                    blurRadius: 24,
                  ),
                ],
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  IconButton.filledTonal(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(LucideIcons.x),
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.black54,
                      foregroundColor: AuralisColors.textPrimary,
                    ),
                  ),
                  const SizedBox(width: 12),
                  const Text(
                    'Scan Pairing QR',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_errorText != null)
            Positioned(
              left: 24,
              right: 24,
              bottom: 48,
              child: Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: AuralisColors.error.withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  _errorText!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

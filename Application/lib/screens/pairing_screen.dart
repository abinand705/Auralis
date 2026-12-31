import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../core/storage/local_prefs.dart';
import '../core/theme/auralis_theme.dart';
import '../models/paired_pc.dart';
import '../widgets/glass_card.dart';

class PairingScreen extends StatefulWidget {
  const PairingScreen({
    super.key,
    required this.prefs,
    required this.onPaired,
  });

  final LocalPrefs prefs;
  final void Function(PairedPc pc) onPaired;

  @override
  State<PairingScreen> createState() => _PairingScreenState();
}

class _PairingScreenState extends State<PairingScreen> {
  bool _verifying = false;
  String? _statusMessage;

  Future<void> _startScan() async {
    final permission = await Permission.camera.request();
    if (!permission.isGranted) {
      if (!mounted) return;
      setState(() {
        _statusMessage = 'Camera permission is required to scan the QR code.';
      });
      return;
    }

    if (!mounted) return;
    final decoded = await Navigator.of(context).push<PairedPc>(
      MaterialPageRoute(builder: (_) => const _PlainQrScannerPage()),
    );
    if (decoded == null || !mounted) return;

    await _verifyAndSave(decoded);
  }

  /// Connects to `ws://<host>:<port>/ws?token=<token>` to verify the token and
  /// receive the real PC name before persisting the pairing.
  Future<void> _verifyAndSave(PairedPc candidate) async {
    if (candidate.host.isEmpty) {
      setState(() {
        _statusMessage =
            'Token-only QR received. PC host could not be resolved on LAN.';
      });
      return;
    }

    setState(() {
      _verifying = true;
      _statusMessage = 'Verifying pairing over local Wi-Fi...';
    });

    String verifiedName = 'Windows PC';
    WebSocketChannel? channel;
    StreamSubscription<dynamic>? sub;

    try {
      channel = WebSocketChannel.connect(candidate.wsUri);
      final completer = Completer<bool>();

      await channel.ready.timeout(const Duration(seconds: 5));
      sub = channel.stream.listen(
        (raw) {
          if (raw is String) {
            try {
              final json = jsonDecode(raw);
              if (json is Map<String, dynamic> && json['type'] == 'welcome') {
                final name = (json['pcName'] as String? ?? '').trim();
                if (name.isNotEmpty) verifiedName = name;
              }
            } catch (_) {}
          }
          if (!completer.isCompleted) completer.complete(true);
        },
        onError: (_) {
          if (!completer.isCompleted) completer.complete(false);
        },
        onDone: () {
          if (!completer.isCompleted) completer.complete(false);
        },
      );

      final ok = await completer.future.timeout(
        const Duration(seconds: 3),
        onTimeout: () => true,
      );

      if (!ok) {
        if (!mounted) return;
        setState(() {
          _verifying = false;
          _statusMessage = 'Token rejected or PC unreachable.';
        });
        return;
      }

      final verifiedPc = candidate.copyWith(pcName: verifiedName);
      await widget.prefs.savePairedPc(verifiedPc);
      if (!mounted) return;
      setState(() {
        _verifying = false;
        _statusMessage = null;
      });
      widget.onPaired(verifiedPc);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _verifying = false;
        _statusMessage =
            'Could not connect to PC. Check that phone and PC are on the same Wi-Fi.';
      });
    } finally {
      await sub?.cancel();
      await channel?.sink.close();
    }
  }

  @override
  Widget build(BuildContext context) {
    return AuralisAmbientBackdrop(
      child: Scaffold(
        backgroundColor: Colors.transparent,
        appBar: AppBar(title: const Text('Pair with Auralis PC')),
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: GlassCard(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      width: 72,
                      height: 72,
                      decoration: BoxDecoration(
                        color: AuralisColors.mintSoft,
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: AuralisColors.mint.withValues(alpha: 0.35),
                        ),
                      ),
                      child: const Icon(
                        Icons.qr_code_scanner_rounded,
                        size: 36,
                        color: AuralisColors.mint,
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'Connect to your PC',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Open Auralis Settings → Phone Drop Zone on your Windows PC and scan the pairing QR code.',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: _verifying ? null : _startScan,
                    icon: _verifying
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.camera_alt_rounded),
                    label: Text(
                      _verifying ? 'Verifying...' : 'Scan Pairing QR',
                    ),
                  ),
                  if (_statusMessage != null) ...[
                    const SizedBox(height: 16),
                    Text(
                      _statusMessage!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: AuralisColors.danger),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PlainQrScannerPage extends StatefulWidget {
  const _PlainQrScannerPage();

  @override
  State<_PlainQrScannerPage> createState() => _PlainQrScannerPageState();
}

class _PlainQrScannerPageState extends State<_PlainQrScannerPage> {
  final MobileScannerController _controller = MobileScannerController();
  bool _done = false;
  String? _error;

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final barcode in capture.barcodes) {
      final raw = barcode.rawValue;
      if (raw == null || raw.isEmpty) continue;
      final parsed = PairedPc.tryParseQr(raw);
      if (parsed != null) {
        _done = true;
        Navigator.of(context).pop(parsed);
        return;
      }
      setState(() {
        _error = 'Invalid Auralis pairing QR code.';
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
      appBar: AppBar(title: const Text('Scan QR Code')),
      body: Stack(
        children: [
          MobileScanner(controller: _controller, onDetect: _onDetect),
          if (_error != null)
            Positioned(
              left: 16,
              right: 16,
              bottom: 24,
              child: Material(
                color: Colors.redAccent,
                borderRadius: BorderRadius.circular(8),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(
                    _error!,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:receive_sharing_intent/receive_sharing_intent.dart';

import 'screens/home_screen.dart';
import 'screens/pairing_screen.dart';
import 'services/auralis_client.dart';
import 'services/notification_service.dart';
import 'services/storage_service.dart';
import 'theme/auralis_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      systemNavigationBarColor: AuralisColors.background,
      systemNavigationBarIconBrightness: Brightness.light,
    ),
  );

  await NotificationService.instance.init();

  final storage = StorageService();
  final client = AuralisClient(
    storage: storage,
    notifications: NotificationService.instance,
  );
  await client.init();

  runApp(AuralisLinkApp(client: client));
}

class AuralisLinkApp extends StatefulWidget {
  const AuralisLinkApp({super.key, required this.client});

  final AuralisClient client;

  @override
  State<AuralisLinkApp> createState() => _AuralisLinkAppState();
}

class _AuralisLinkAppState extends State<AuralisLinkApp>
    with WidgetsBindingObserver {
  final GlobalKey<NavigatorState> _navKey = GlobalKey<NavigatorState>();
  StreamSubscription<List<SharedMediaFile>>? _shareSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initShareIntentListener();
  }

  void _initShareIntentListener() {
    _shareSub = ReceiveSharingIntent.instance.getMediaStream().listen(
      (files) {
        if (files.isNotEmpty) {
          _handleSharedItems(files);
        }
      },
      onError: (_) {},
    );

    ReceiveSharingIntent.instance.getInitialMedia().then((files) {
      if (files.isNotEmpty) {
        _handleSharedItems(files);
        ReceiveSharingIntent.instance.reset();
      }
    });
  }

  void _handleSharedItems(List<SharedMediaFile> files) {
    final ctx = _navKey.currentContext;
    if (ctx == null || widget.client.pairedPc == null) return;

    showModalBottomSheet<void>(
      context: ctx,
      isDismissible: false,
      enableDrag: false,
      backgroundColor: AuralisColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
        side: BorderSide(color: AuralisColors.border),
      ),
      builder: (sheetCtx) => _ShareUploadSheet(
        client: widget.client,
        sharedFiles: files,
      ),
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    widget.client.setAppForeground(state == AppLifecycleState.resumed);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _shareSub?.cancel();
    widget.client.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: _navKey,
      title: 'Auralis Link',
      debugShowCheckedModeBanner: false,
      theme: AuralisTheme.dark,
      scrollBehavior: const CleanScrollBehavior(),
      home: _RootRouter(client: widget.client),
    );
  }
}

class _RootRouter extends StatefulWidget {
  const _RootRouter({required this.client});

  final AuralisClient client;

  @override
  State<_RootRouter> createState() => _RootRouterState();
}

class _RootRouterState extends State<_RootRouter> {
  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.client,
      builder: (context, _) {
        if (widget.client.pairedPc == null) {
          return PairingScreen(
            client: widget.client,
            onPaired: () => setState(() {}),
          );
        }
        return HomeScreen(
          client: widget.client,
          onUnpaired: () => setState(() {}),
        );
      },
    );
  }
}

class _ShareUploadSheet extends StatefulWidget {
  const _ShareUploadSheet({
    required this.client,
    required this.sharedFiles,
  });

  final AuralisClient client;
  final List<SharedMediaFile> sharedFiles;

  @override
  State<_ShareUploadSheet> createState() => _ShareUploadSheetState();
}

class _ShareUploadSheetState extends State<_ShareUploadSheet> {
  double _progress = 0.0;
  String _label = 'Preparing transfer…';
  bool _done = false;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _startUpload();
  }

  Future<void> _startUpload() async {
    var allOk = true;
    final total = widget.sharedFiles.length;

    for (var i = 0; i < total; i++) {
      final shared = widget.sharedFiles[i];
      if (!mounted) return;

      final isText =
          shared.type == SharedMediaType.text || shared.type == SharedMediaType.url;
      setState(() {
        _label = isText
            ? 'Sending ${shared.type == SharedMediaType.url ? 'link' : 'text'}…'
            : 'Sending ${i + 1}/$total…';
      });

      final ok = isText
          ? await widget.client.sendText(shared.path)
          : await widget.client.sendFile(
              shared.path,
              isPhoto: shared.type == SharedMediaType.image,
              onProgress: (p) {
                if (mounted) {
                  setState(() => _progress = (i + p) / total);
                }
              },
            );

      if (!ok) allOk = false;
    }

    if (!mounted) return;
    setState(() {
      _progress = 1.0;
      _done = allOk;
      _failed = !allOk;
      _label = allOk ? 'Sent to PC ✓' : 'Could not reach PC';
    });

    await Future<void>.delayed(const Duration(milliseconds: 1600));
    if (mounted) {
      Navigator.of(context).pop();
    }
  }

  @override
  Widget build(BuildContext context) {
    final accent = _failed ? AuralisColors.error : AuralisColors.mint;
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 22, 24, 30),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: accent.withValues(alpha: 0.16),
              shape: BoxShape.circle,
            ),
            child: Icon(
              _done
                  ? LucideIcons.check
                  : _failed
                      ? LucideIcons.circleAlert
                      : LucideIcons.send,
              color: accent,
              size: 22,
            ),
          ),
          const SizedBox(height: 14),
          Text(
            _label,
            style: const TextStyle(
              fontSize: 16.5,
              fontWeight: FontWeight.w700,
              color: AuralisColors.textPrimary,
            ),
          ),
          const SizedBox(height: 14),
          if (!_done && !_failed)
            ClipRRect(
              borderRadius: BorderRadius.circular(99),
              child: LinearProgressIndicator(
                value: _progress > 0 ? _progress : null,
                minHeight: 6,
                backgroundColor: Colors.white12,
                valueColor: const AlwaysStoppedAnimation(AuralisColors.mint),
              ),
            ),
        ],
      ),
    );
  }
}

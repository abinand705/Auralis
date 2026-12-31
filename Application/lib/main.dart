import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:receive_sharing_intent/receive_sharing_intent.dart';

import 'core/network/file_transfer.dart';
import 'core/network/ws_client.dart';
import 'core/storage/local_prefs.dart';
import 'core/theme/auralis_theme.dart';
import 'models/paired_pc.dart';
import 'screens/home_drop_screen.dart';
import 'screens/pairing_screen.dart';
import 'screens/remote_screen.dart';
import 'screens/settings_screen.dart';
import 'screens/splash_screen.dart';
import 'widgets/floating_nav_bar.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AuralisLinkApp());
}

class AuralisLinkApp extends StatefulWidget {
  const AuralisLinkApp({super.key});

  @override
  State<AuralisLinkApp> createState() => _AuralisLinkAppState();
}

class _AuralisLinkAppState extends State<AuralisLinkApp>
    with WidgetsBindingObserver {
  final GlobalKey<ScaffoldMessengerState> _messengerKey =
      GlobalKey<ScaffoldMessengerState>();
  final GlobalKey<NavigatorState> _navKey = GlobalKey<NavigatorState>();

  final LocalPrefs _prefs = LocalPrefs();
  final FileTransferService _fileTransfer = FileTransferService();
  final AuralisWsClient _wsClient = AuralisWsClient();
  final PageController _pageController = PageController();

  StreamSubscription<WsIncomingEvent>? _wsSub;
  StreamSubscription<List<SharedMediaFile>>? _shareSub;
  Timer? _introTimer;

  PairedPc? _pairedPc;
  WsConnectionStatus _wsStatus = WsConnectionStatus.disconnected;
  AppPreferences _appPrefs = const AppPreferences();
  List<TransferHistoryEntry> _history = [];
  double? _receiveProgress;
  TransferProgressInfo? _receiveProgressInfo;
  String? _receivingFileName;
  bool _sharedPreparing = false;
  bool _sharedUploading = false;
  bool _sharedCancelRequested = false;
  String _sharedFileName = '';
  int _sharedFileCount = 0;
  TransferProgressInfo? _sharedProgressInfo;
  CancelToken? _sharedCancelToken;
  int _tabIndex = 0;
  bool _loading = true;
  bool _introDone = false;
  AppLifecycleState _lifecycleState = AppLifecycleState.resumed;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _introTimer = Timer(const Duration(milliseconds: 1100), () {
      if (mounted) {
        setState(() => _introDone = true);
      }
    });
    _init();
  }

  void _selectTab(int idx) {
    if (_tabIndex == idx) return;
    setState(() => _tabIndex = idx);
    if (_pageController.hasClients) {
      unawaited(
        _pageController.animateToPage(
          idx,
          duration: const Duration(milliseconds: 280),
          curve: Curves.easeOutCubic,
        ),
      );
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _lifecycleState = state;
  }

  Future<void> _init() async {
    unawaited(TransferNotificationService.instance.init());
    _wsSub = _wsClient.events.listen((event) {
      if (!mounted) return;
      if (event.type == 'status' && event.status != null) {
        setState(() => _wsStatus = event.status!);
      } else if (event.type == 'welcome' &&
          event.pcName != null &&
          _pairedPc != null) {
        final updated = _pairedPc!.copyWith(pcName: event.pcName);
        setState(() => _pairedPc = updated);
        unawaited(_prefs.savePairedPc(updated));
      } else if (event.type == 'file' && event.data != null) {
        unawaited(_handleIncomingFile(event.data!));
      }
    });

    final savedPc = await _prefs.loadPairedPc();
    final savedHistory = await _prefs.loadHistory();
    final savedAppPrefs = await _prefs.loadPrefs();
    if (!mounted) return;
    setState(() {
      _pairedPc = savedPc;
      _history = savedHistory;
      _appPrefs = savedAppPrefs;
      _loading = false;
    });
    if (savedPc != null && savedAppPrefs.autoConnectWifi) {
      _wsClient.connect(savedPc);
    }

    _initShareSheet();
  }

  Future<void> _handleIncomingFile(Map<String, dynamic> data) async {
    final pc = _pairedPc;
    if (pc == null) return;

    final ackId = (data['id'] as String? ??
            DateTime.now().microsecondsSinceEpoch.toString())
        .trim();
    final fileId = (data['fileId'] as String? ?? ackId).trim();
    final fileName = (data['fileName'] as String? ?? 'file').trim();
    final expectedSize = (data['size'] as num?)?.toInt() ?? 0;

    if (mounted) {
      setState(() {
        _receivingFileName = fileName;
        _receiveProgress = 0.0;
        _receiveProgressInfo = null;
      });
    }

    final res = await _fileTransfer.downloadFile(
      fileId,
      fileName,
      expectedSize,
      pc,
      preferredReceiveDir: _appPrefs.receiveDir,
      onProgress: (_, _) {},
      onProgressInfo: (info) {
        if (!mounted) return;
        setState(() {
          _receiveProgress = info.fraction;
          _receiveProgressInfo = info;
        });
      },
    );

    _wsClient.sendAck(ackId, res.isSuccess ? 'done' : 'error');

    final updated = await _prefs.addHistory(
      TransferHistoryEntry(
        id: ackId,
        fileName: fileName,
        fileSize: res.fileSize > 0 ? res.fileSize : expectedSize,
        direction: 'received',
        status: res.isSuccess ? 'completed' : 'failed',
        timestamp: DateTime.now().toIso8601String(),
        localPath: res.localPath,
      ),
    );

    if (!mounted) return;
    setState(() {
      _history = updated;
      _receivingFileName = null;
      _receiveProgress = null;
      _receiveProgressInfo = null;
    });

    final isBackgrounded = _lifecycleState != AppLifecycleState.resumed;
    if (res.isSuccess &&
        res.localPath != null &&
        res.localPath!.isNotEmpty &&
        (isBackgrounded || _tabIndex != 0)) {
      unawaited(
        TransferNotificationService.instance.showDownloadComplete(
          fileName: fileName,
          fileSize: res.fileSize > 0 ? res.fileSize : expectedSize,
          filePath: res.localPath!,
        ),
      );
    }

    _messengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text(
          res.message ??
              (res.isSuccess ? 'Received $fileName' : 'Download failed'),
        ),
      ),
    );
  }

  void _initShareSheet() {
    _shareSub = ReceiveSharingIntent.instance.getMediaStream().listen(
      (files) {
        if (files.isNotEmpty) {
          unawaited(_handleSharedFiles(files));
        }
      },
      onError: (_) {},
    );

    ReceiveSharingIntent.instance.getInitialMedia().then((files) {
      if (files.isNotEmpty) {
        unawaited(_handleSharedFiles(files));
        ReceiveSharingIntent.instance.reset();
      }
    });
  }

  void _cancelSharedUpload() {
    setState(() {
      _sharedCancelRequested = true;
      _sharedPreparing = false;
    });
    _sharedCancelToken?.cancel('Cancelled by user');
  }

  Future<void> _handleSharedFiles(List<SharedMediaFile> files) async {
    final pc = _pairedPc;
    if (pc == null) {
      _messengerKey.currentState?.showSnackBar(
        const SnackBar(
          content: Text('Please pair with your Auralis PC first.'),
        ),
      );
      return;
    }

    final binaryFiles = files
        .where(
          (s) =>
              s.type != SharedMediaType.text && s.type != SharedMediaType.url,
        )
        .toList();
    if (binaryFiles.isNotEmpty && mounted) {
      setState(() {
        _sharedPreparing = true;
        _sharedUploading = true;
        _sharedCancelRequested = false;
        _sharedFileCount = binaryFiles.length;
        _sharedFileName = '';
        _sharedProgressInfo = null;
      });
      _selectTab(0);
    }

    try {
      for (final shared in files) {
        if (_sharedCancelRequested) break;
        final isText = shared.type == SharedMediaType.text ||
            shared.type == SharedMediaType.url;
        if (isText) {
          final ok = _wsClient.sendClipboard(shared.path);
          _messengerKey.currentState?.showSnackBar(
            SnackBar(
              content: Text(
                ok ? 'Shared link/text sent to PC' : 'Could not send to PC',
              ),
            ),
          );
        } else {
          final file = File(shared.path);
          final fileName = file.uri.pathSegments.isNotEmpty
              ? file.uri.pathSegments.last
              : 'shared_file';
          final token = CancelToken();
          if (mounted) {
            setState(() {
              _sharedPreparing = true;
              _sharedFileName = fileName;
              _sharedProgressInfo = null;
              _sharedCancelToken = token;
            });
          }
          final res = await _fileTransfer.uploadFile(
            file,
            pc,
            cancelToken: token,
            onProgress: (_, _) {},
            onProgressInfo: (info) {
              if (!mounted) return;
              setState(() {
                if (info.transferred > 0) {
                  _sharedPreparing = false;
                }
                _sharedProgressInfo = info;
              });
            },
          );
          final updated = await _prefs.addHistory(
            TransferHistoryEntry(
              id: DateTime.now().microsecondsSinceEpoch.toString(),
              fileName: fileName,
              fileSize: res.fileSize,
              direction: 'sent',
              status: res.isSuccess ? 'completed' : 'failed',
              timestamp: DateTime.now().toIso8601String(),
              localPath: res.localPath,
            ),
          );
          if (mounted) {
            setState(() => _history = updated);
          }
          _messengerKey.currentState?.showSnackBar(
            SnackBar(content: Text(res.message ?? 'Shared file processed')),
          );
          if (res.status == UploadStatus.cancelled) break;
        }
      }
    } finally {
      if (mounted && binaryFiles.isNotEmpty) {
        setState(() {
          _sharedPreparing = false;
          _sharedUploading = false;
          _sharedCancelRequested = false;
          _sharedFileName = '';
          _sharedFileCount = 0;
          _sharedProgressInfo = null;
          _sharedCancelToken = null;
        });
      }
    }
  }

  Future<void> _recordHistory(TransferHistoryEntry entry) async {
    final updated = await _prefs.addHistory(entry);
    if (mounted) setState(() => _history = updated);
  }

  Future<void> _clearHistory() async {
    await _prefs.clearHistory();
    if (mounted) setState(() => _history = []);
  }

  Future<void> _updatePreferences(AppPreferences next) async {
    await _prefs.savePrefs(next);
    if (!mounted) return;
    setState(() => _appPrefs = next);
  }

  Future<void> _openPairingScreen() async {
    await _navKey.currentState?.push<void>(
      MaterialPageRoute(
        builder: (ctx) => PairingScreen(
          prefs: _prefs,
          onPaired: (pc) {
            setState(() => _pairedPc = pc);
            _wsClient.connect(pc);
            Navigator.of(ctx).pop();
          },
        ),
      ),
    );
  }

  Future<void> _unpair() async {
    _wsClient.disconnect();
    await _prefs.clearPairedPc();
    if (!mounted) return;
    setState(() {
      _pairedPc = null;
      _wsStatus = WsConnectionStatus.disconnected;
    });
  }

  ThemeMode get _resolvedThemeMode {
    switch (_appPrefs.themeMode) {
      case 'light':
        return ThemeMode.light;
      case 'dark':
        return ThemeMode.dark;
      default:
        return ThemeMode.system;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _introTimer?.cancel();
    _pageController.dispose();
    _wsSub?.cancel();
    _shareSub?.cancel();
    _wsClient.dispose();
    _fileTransfer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Auralis Link',
      navigatorKey: _navKey,
      scaffoldMessengerKey: _messengerKey,
      debugShowCheckedModeBanner: false,
      themeMode: _resolvedThemeMode,
      theme: AuralisTheme.light(),
      darkTheme: AuralisTheme.dark(),
      home: AnimatedSwitcher(
        duration: const Duration(milliseconds: 300),
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeOutCubic,
        child: (_loading || !_introDone)
            ? const SplashScreen(key: ValueKey('splash'))
            : Scaffold(
                key: const ValueKey('shell'),
                extendBody: true,
                body: PageView(
                  controller: _pageController,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    HomeDropScreen(
                      pairedPc: _pairedPc,
                      wsStatus: _wsStatus,
                      wsClient: _wsClient,
                      fileTransfer: _fileTransfer,
                      history: _history,
                      receivingFileName: _receivingFileName,
                      receiveProgress: _receiveProgress,
                      receiveProgressInfo: _receiveProgressInfo,
                      sharedPreparing: _sharedPreparing,
                      sharedUploading: _sharedUploading,
                      sharedFileName: _sharedFileName,
                      sharedFileCount: _sharedFileCount,
                      sharedProgressInfo: _sharedProgressInfo,
                      onCancelShared: _cancelSharedUpload,
                      onRecordHistory: _recordHistory,
                      onClearHistory: _clearHistory,
                      onOpenPair: _openPairingScreen,
                      onUnpair: _unpair,
                    ),
                    RemoteScreen(
                      wsClient: _wsClient,
                      prefs: _prefs,
                      isConnected: _wsStatus == WsConnectionStatus.connected &&
                          _pairedPc != null,
                    ),
                    SettingsScreen(
                      pairedPc: _pairedPc,
                      wsStatus: _wsStatus,
                      preferences: _appPrefs,
                      onUpdatePreferences: _updatePreferences,
                      onOpenPair: _openPairingScreen,
                      onUnpair: _unpair,
                      onClearHistory: _clearHistory,
                    ),
                  ],
                ),
                bottomNavigationBar: FloatingNavBar(
                  selectedIndex: _tabIndex,
                  onDestinationSelected: _selectTab,
                ),
              ),
      ),
    );
  }
}

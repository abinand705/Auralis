import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';

import '../../models/paired_pc.dart';

String _formatNotificationBytes(int bytes) {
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

class TransferNotificationService {
  TransferNotificationService._();

  static final TransferNotificationService instance =
      TransferNotificationService._();

  static const String _channelId = 'auralis_transfers';
  static const String _channelName = 'Transfers';
  static const String _channelDesc =
      'Notifications for completed PC to Phone file transfers.';

  final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  int _nextId = 1000;

  Future<void> init() async {
    if (_initialized) return;
    try {
      const androidSettings =
          AndroidInitializationSettings('@mipmap/ic_launcher');
      const settings = InitializationSettings(android: androidSettings);
      await _plugin.initialize(
        settings: settings,
        onDidReceiveNotificationResponse: (response) {
          final path = response.payload;
          if (path != null && path.isNotEmpty) {
            OpenFilex.open(path);
          }
        },
      );
      _initialized = true;
    } catch (e) {
      debugPrint('[Auralis Notify] Init error: $e');
    }
  }

  Future<void> showDownloadComplete({
    required String fileName,
    required int fileSize,
    required String filePath,
  }) async {
    if (!_initialized) {
      await init();
    }
    if (!_initialized) return;

    try {
      const androidDetails = AndroidNotificationDetails(
        _channelId,
        _channelName,
        channelDescription: _channelDesc,
        importance: Importance.defaultImportance,
        priority: Priority.defaultPriority,
      );
      const details = NotificationDetails(android: androidDetails);
      final id = _nextId++;
      await _plugin.show(
        id: id,
        title: 'Received $fileName',
        body: '${_formatNotificationBytes(fileSize)} • Tap to open',
        notificationDetails: details,
        payload: filePath,
      );
    } catch (e) {
      debugPrint('[Auralis Notify] Show error: $e');
    }
  }
}

enum UploadStatus { success, cancelled, error }

String formatTransferSpeed(double bytesPerSecond) {
  if (bytesPerSecond <= 0 || bytesPerSecond.isNaN || bytesPerSecond.isInfinite) {
    return '';
  }
  const mb = 1024 * 1024;
  if (bytesPerSecond < mb) {
    final kb = bytesPerSecond / 1024;
    return '${kb.toStringAsFixed(kb < 10 ? 1 : 0)} KB/s';
  }
  return '${(bytesPerSecond / mb).toStringAsFixed(1)} MB/s';
}

String formatTransferEta(Duration? eta) {
  if (eta == null || eta.isNegative) return '';
  final totalSeconds = eta.inSeconds;
  if (totalSeconds <= 0) return '';
  if (totalSeconds < 60) {
    return '~${totalSeconds}s left';
  }
  final minutes = totalSeconds ~/ 60;
  final seconds = totalSeconds % 60;
  if (seconds == 0) {
    return '~${minutes}m left';
  }
  return '~${minutes}m ${seconds}s left';
}

class TransferProgressInfo {
  const TransferProgressInfo({
    required this.transferred,
    required this.total,
    required this.bytesPerSecond,
    this.eta,
  });

  final int transferred;
  final int total;
  final double bytesPerSecond;
  final Duration? eta;

  double get fraction =>
      total > 0 ? (transferred / total).clamp(0.0, 1.0) : 0.0;

  int get percent => (fraction * 100).round();

  String get speedLabel => formatTransferSpeed(bytesPerSecond);

  String get etaLabel => formatTransferEta(eta);

  String get summaryLine {
    final parts = <String>['$percent%'];
    final speed = speedLabel;
    if (speed.isNotEmpty) parts.add(speed);
    final remaining = etaLabel;
    if (remaining.isNotEmpty) parts.add(remaining);
    return parts.join(' • ');
  }
}

class FileUploadResult {
  const FileUploadResult({
    required this.status,
    this.message,
    this.fileSize = 0,
    this.localPath,
  });

  final UploadStatus status;
  final String? message;
  final int fileSize;
  final String? localPath;

  bool get isSuccess => status == UploadStatus.success;
}

class FileTransferService {
  FileTransferService()
      : _dio = Dio(
          BaseOptions(
            connectTimeout: const Duration(seconds: 15),
            receiveTimeout: const Duration(minutes: 60),
            sendTimeout: const Duration(minutes: 60),
          ),
        );

  final Dio _dio;

  Future<Directory> _resolveSafeReceiveDir({String? preferredDir}) async {
    if (preferredDir != null && preferredDir.trim().isNotEmpty) {
      final custom = Directory(preferredDir.trim());
      try {
        if (!await custom.exists()) {
          await custom.create(recursive: true);
        }
        // Verify write access on Android scoped storage before streaming.
        final probe = File('${custom.path}/.auralis_probe');
        await probe.writeAsString('ok');
        await probe.delete();
        return custom;
      } catch (e) {
        debugPrint(
          '[Auralis Download] Custom dir not writable ($preferredDir), falling back: $e',
        );
      }
    }
    // Scoped-storage safe writable directory on Android 11+ (avoids EACCES stalls).
    final base = await getExternalStorageDirectory() ??
        await getApplicationDocumentsDirectory();
    final dir = Directory('${base.path}/Auralis');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  String _uniquePath(Directory dir, String fileName) {
    final sanitized = fileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
    final candidate = File('${dir.path}/$sanitized');
    if (!candidate.existsSync()) return candidate.path;

    final dot = sanitized.lastIndexOf('.');
    final stem = dot > 0 ? sanitized.substring(0, dot) : sanitized;
    final ext = dot > 0 ? sanitized.substring(dot) : '';
    for (var i = 1; i < 1000; i++) {
      final next = File('${dir.path}/${stem}_$i$ext');
      if (!next.existsSync()) return next.path;
    }
    return '${dir.path}/${DateTime.now().millisecondsSinceEpoch}_$sanitized';
  }

  Future<FileUploadResult> uploadFile(
    File file,
    PairedPc pc, {
    required void Function(int sent, int total) onProgress,
    void Function(TransferProgressInfo info)? onProgressInfo,
    CancelToken? cancelToken,
  }) async {
    if (!await file.exists()) {
      return const FileUploadResult(
        status: UploadStatus.error,
        message: 'File not found on device.',
      );
    }

    final fileName = file.uri.pathSegments.isNotEmpty
        ? file.uri.pathSegments.last
        : 'upload.bin';
    final fileSize = await file.length();
    final stopwatch = Stopwatch()..start();
    var lastPct = -1;
    var lastEmitMs = 0;

    try {
      final formData = FormData.fromMap({
        'file': await MultipartFile.fromFile(file.path, filename: fileName),
      });

      final response = await _dio.postUri<dynamic>(
        pc.uploadUri(),
        data: formData,
        cancelToken: cancelToken,
        options: Options(
          headers: {
            'X-Auralis-Token': pc.token,
            'Connection': 'close',
          },
        ),
        onSendProgress: (sent, total) {
          final effectiveTotal = total > 0 ? total : fileSize;
          final elapsedMs = stopwatch.elapsedMilliseconds;
          final pct = effectiveTotal > 0
              ? ((sent / effectiveTotal) * 100).round()
              : 0;
          final shouldEmit = pct >= 100 ||
              lastPct < 0 ||
              (pct - lastPct).abs() >= 1 ||
              elapsedMs - lastEmitMs >= 250;
          if (shouldEmit) {
            lastPct = pct;
            lastEmitMs = elapsedMs;
            onProgress(sent, effectiveTotal);
            if (onProgressInfo != null) {
              final elapsedSec = elapsedMs / 1000.0;
              final bytesPerSec = elapsedSec > 0 ? sent / elapsedSec : 0.0;
              final eta = effectiveTotal > 0 &&
                      bytesPerSec > 0 &&
                      sent < effectiveTotal
                  ? Duration(
                      seconds: ((effectiveTotal - sent) / bytesPerSec).ceil(),
                    )
                  : null;
              onProgressInfo(
                TransferProgressInfo(
                  transferred: sent,
                  total: effectiveTotal,
                  bytesPerSecond: bytesPerSec,
                  eta: eta,
                ),
              );
            }
          }
        },
      );

      if (response.statusCode != null &&
          response.statusCode! >= 200 &&
          response.statusCode! < 300) {
        return FileUploadResult(
          status: UploadStatus.success,
          message: 'File sent successfully',
          fileSize: fileSize,
          localPath: file.path,
        );
      }

      debugPrint(
        '[Auralis Upload] Unexpected HTTP ${response.statusCode} for $fileName',
      );
      return FileUploadResult(
        status: UploadStatus.error,
        message: 'Upload rejected (HTTP ${response.statusCode})',
        fileSize: fileSize,
        localPath: file.path,
      );
    } on DioException catch (e) {
      debugPrint(
        '[Auralis Upload] DioException type=${e.type} status=${e.response?.statusCode} msg=${e.message}',
      );
      if (CancelToken.isCancel(e)) {
        return FileUploadResult(
          status: UploadStatus.cancelled,
          message: 'Transfer cancelled',
          fileSize: fileSize,
          localPath: file.path,
        );
      }
      if (e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout) {
        return FileUploadResult(
          status: UploadStatus.error,
          message: 'Connection timed out — check Wi-Fi.',
          fileSize: fileSize,
          localPath: file.path,
        );
      }
      if (e.response?.statusCode == 401) {
        return FileUploadResult(
          status: UploadStatus.error,
          message: 'Invalid pairing token — please re-pair QR.',
          fileSize: fileSize,
          localPath: file.path,
        );
      }
      return FileUploadResult(
        status: UploadStatus.error,
        message: e.message ?? 'Could not reach PC.',
        fileSize: fileSize,
        localPath: file.path,
      );
    } catch (e) {
      debugPrint('[Auralis Upload] Error: $e');
      return FileUploadResult(
        status: UploadStatus.error,
        message: e.toString(),
        fileSize: fileSize,
        localPath: file.path,
      );
    } finally {
      stopwatch.stop();
    }
  }

  Future<FileUploadResult> downloadFile(
    String fileId,
    String fileName,
    int expectedSize,
    PairedPc pc, {
    String? preferredReceiveDir,
    required void Function(int received, int total) onProgress,
    void Function(TransferProgressInfo info)? onProgressInfo,
    CancelToken? cancelToken,
  }) async {
    final stopwatch = Stopwatch()..start();
    var lastPct = -1;
    var lastEmitMs = 0;
    var lastReceived = 0;
    String? savePath;

    try {
      final dir = await _resolveSafeReceiveDir(
        preferredDir: preferredReceiveDir,
      );
      savePath = _uniquePath(dir, fileName);

      final response = await _dio.downloadUri(
        pc.downloadUri(fileId),
        savePath,
        cancelToken: cancelToken,
        deleteOnError: true,
        options: Options(
          headers: {
            'X-Auralis-Token': pc.token,
            'Connection': 'close',
          },
          responseType: ResponseType.stream,
        ),
        onReceiveProgress: (received, total) {
          lastReceived = received;
          final effectiveTotal = total > 0 ? total : expectedSize;
          final elapsedMs = stopwatch.elapsedMilliseconds;
          final pct = effectiveTotal > 0
              ? ((received / effectiveTotal) * 100).round()
              : 0;
          final shouldEmit = pct >= 100 ||
              lastPct < 0 ||
              (pct - lastPct).abs() >= 1 ||
              elapsedMs - lastEmitMs >= 250;
          if (shouldEmit) {
            lastPct = pct;
            lastEmitMs = elapsedMs;
            onProgress(received, effectiveTotal);
            if (onProgressInfo != null) {
              final elapsedSec = elapsedMs / 1000.0;
              final bytesPerSec = elapsedSec > 0 ? received / elapsedSec : 0.0;
              final eta = effectiveTotal > 0 &&
                      bytesPerSec > 0 &&
                      received < effectiveTotal
                  ? Duration(
                      seconds:
                          ((effectiveTotal - received) / bytesPerSec).ceil(),
                    )
                  : null;
              onProgressInfo(
                TransferProgressInfo(
                  transferred: received,
                  total: effectiveTotal,
                  bytesPerSecond: bytesPerSec,
                  eta: eta,
                ),
              );
            }
          }
        },
      );

      final actualSize = await File(savePath).length();
      final totalElapsedSec = stopwatch.elapsedMilliseconds / 1000.0;
      debugPrint(
        '[Auralis Download] HTTP ${response.statusCode} complete: $fileName ($actualSize bytes) -> $savePath',
      );
      onProgress(actualSize, actualSize);
      onProgressInfo?.call(
        TransferProgressInfo(
          transferred: actualSize,
          total: actualSize,
          bytesPerSecond:
              totalElapsedSec > 0 ? actualSize / totalElapsedSec : 0.0,
        ),
      );
      return FileUploadResult(
        status: UploadStatus.success,
        message: 'Received $fileName',
        fileSize: actualSize,
        localPath: savePath,
      );
    } on DioException catch (e) {
      debugPrint(
        '[Auralis Download] DioException status=${e.response?.statusCode} received=$lastReceived/$expectedSize msg=${e.message}',
      );
      if (CancelToken.isCancel(e)) {
        return FileUploadResult(
          status: UploadStatus.cancelled,
          message: 'Download cancelled',
          fileSize: expectedSize,
        );
      }
      return FileUploadResult(
        status: UploadStatus.error,
        message: e.message ?? 'Download failed (HTTP ${e.response?.statusCode})',
        fileSize: expectedSize,
      );
    } catch (e) {
      debugPrint(
        '[Auralis Download] Error received=$lastReceived/$expectedSize: $e',
      );
      return FileUploadResult(
        status: UploadStatus.error,
        message: e.toString(),
        fileSize: expectedSize,
      );
    } finally {
      stopwatch.stop();
    }
  }

  void dispose() {
    _dio.close();
  }
}

import 'package:dio/dio.dart';
import 'package:package_info_plus/package_info_plus.dart';

class UpdateCheckResult {
  const UpdateCheckResult({
    required this.hasUpdate,
    required this.currentVersion,
    required this.latestVersion,
    required this.downloadUrl,
    this.releaseNotes = '',
  });

  final bool hasUpdate;
  final String currentVersion;
  final String latestVersion;
  final String downloadUrl;
  final String releaseNotes;
}

class UpdateChecker {
  static const String _releaseApiUrl =
      'https://api.github.com/repos/abinand705/Auralis/releases/latest';
  static const String _fallbackDownloadUrl = 'https://abinandes.vercel.app/';

  static List<int> _parseSemver(String raw) {
    final cleaned = raw.trim().replaceFirst(RegExp(r'^v', caseSensitive: false), '');
    final core = cleaned.split('-').first.split('+').first;
    final parts = core.split('.');
    return [
      parts.isNotEmpty ? (int.tryParse(parts[0]) ?? 0) : 0,
      parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0,
      parts.length > 2 ? (int.tryParse(parts[2]) ?? 0) : 0,
    ];
  }

  static bool _isNewer(String remote, String local) {
    final r = _parseSemver(remote);
    final l = _parseSemver(local);
    for (var i = 0; i < 3; i++) {
      if (r[i] > l[i]) return true;
      if (r[i] < l[i]) return false;
    }
    return false;
  }

  static Future<UpdateCheckResult> checkForUpdates() async {
    final info = await PackageInfo.fromPlatform();
    final currentVersion = info.version;

    final dio = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 8),
        receiveTimeout: const Duration(seconds: 8),
        headers: {'Accept': 'application/vnd.github+json'},
      ),
    );

    try {
      final resp = await dio.get<Map<String, dynamic>>(_releaseApiUrl);
      final data = resp.data ?? {};
      final tagName = (data['tag_name'] as String? ?? '').trim();
      final notes = (data['body'] as String? ?? '').trim();

      var apkUrl = _fallbackDownloadUrl;
      final assets = data['assets'];
      if (assets is List) {
        for (final asset in assets) {
          if (asset is Map<String, dynamic>) {
            final name = (asset['name'] as String? ?? '').toLowerCase();
            final url = (asset['browser_download_url'] as String? ?? '').trim();
            if (name.endsWith('.apk') && url.isNotEmpty) {
              apkUrl = url;
              break;
            }
          }
        }
      }

      final hasUpdate =
          tagName.isNotEmpty && _isNewer(tagName, currentVersion);
      return UpdateCheckResult(
        hasUpdate: hasUpdate,
        currentVersion: currentVersion,
        latestVersion: tagName.isEmpty ? currentVersion : tagName,
        downloadUrl: apkUrl,
        releaseNotes: notes,
      );
    } finally {
      dio.close();
    }
  }
}

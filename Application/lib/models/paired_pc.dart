import 'dart:convert';

const String _pairingObfuscationKey = 'AuralisLinkPairingV1!';

class PairedPc {
  const PairedPc({
    required this.pcName,
    required this.host,
    required this.port,
    required this.token,
  });

  final String pcName;
  final String host;
  final int port;
  final String token;

  String get baseUrl => 'http://$host:$port';

  Uri get wsUri => Uri(
        scheme: 'ws',
        host: host,
        port: port,
        path: '/ws',
        queryParameters: {'token': token},
      );

  Uri uploadUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/upload',
        queryParameters: {'token': token},
      );

  Uri textUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/text',
        queryParameters: {'token': token},
      );

  Uri downloadUri(String fileId) => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/download/$fileId',
        queryParameters: {'token': token},
      );

  Uri pingUri() => Uri(
        scheme: 'http',
        host: host,
        port: port,
        path: '/ping',
        queryParameters: {'token': token},
      );

  PairedPc copyWith({
    String? pcName,
    String? host,
    int? port,
    String? token,
  }) =>
      PairedPc(
        pcName: pcName ?? this.pcName,
        host: host ?? this.host,
        port: port ?? this.port,
        token: token ?? this.token,
      );

  Map<String, dynamic> toJson() => {
        'pcName': pcName,
        'host': host,
        'port': port,
        'token': token,
      };

  String toRawJson() => jsonEncode(toJson());

  factory PairedPc.fromJson(Map<String, dynamic> json) {
    final rawHost = (json['host'] as String? ?? '').trim();
    final rawName = (json['pcName'] as String? ?? '').trim();
    final rawToken = (json['token'] as String? ?? '').trim();
    final rawPort = json['port'];
    final parsedPort = rawPort is int
        ? rawPort
        : int.tryParse(rawPort?.toString() ?? '') ?? 53318;

    if (rawHost.isEmpty) {
      throw const FormatException('Missing PC host address.');
    }

    return PairedPc(
      pcName: rawName.isEmpty ? 'Windows PC' : rawName,
      host: rawHost,
      port: parsedPort.clamp(1, 65535),
      token: rawToken,
    );
  }

  /// Decodes the obfuscated pairing code (`auralis://pair?c=<base64url>`),
  /// token-only URI (`auralis://pair?t=<token>`), or legacy raw JSON payload.
  static PairedPc? tryParseQr(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;

    if (trimmed.startsWith('auralis://pair')) {
      final uri = Uri.tryParse(trimmed);
      if (uri == null) return null;

      final encoded = uri.queryParameters['c'] ?? uri.queryParameters['code'];
      if (encoded != null && encoded.isNotEmpty) {
        try {
          final normalized = base64Url.normalize(encoded);
          final xored = base64Url.decode(normalized);
          final keyBytes = utf8.encode(_pairingObfuscationKey);
          final plainBytes = List<int>.generate(
            xored.length,
            (i) => xored[i] ^ keyBytes[i % keyBytes.length],
          );
          final jsonStr = utf8.decode(plainBytes);
          final decoded = jsonDecode(jsonStr);
          if (decoded is Map<String, dynamic>) {
            return PairedPc.fromJson(decoded);
          }
        } catch (_) {
          return null;
        }
      }

      // Token-only pairing (requires host discovery before handshake).
      final tokenOnly = uri.queryParameters['t'];
      if (tokenOnly != null && tokenOnly.trim().isNotEmpty) {
        return PairedPc(
          pcName: 'Auralis PC',
          host: uri.queryParameters['h']?.trim() ?? '',
          port: int.tryParse(uri.queryParameters['p'] ?? '') ?? 53318,
          token: tokenOnly.trim(),
        );
      }
      return null;
    }

    // Legacy raw JSON fallback.
    try {
      final decoded = jsonDecode(trimmed);
      if (decoded is Map<String, dynamic>) {
        return PairedPc.fromJson(decoded);
      }
      return null;
    } catch (_) {
      return null;
    }
  }
}

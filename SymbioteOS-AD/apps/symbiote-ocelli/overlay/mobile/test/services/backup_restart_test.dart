// Coming back to the app cancels the backup that is running and starts another. The cancelled one must not
// stop its replacement: in Immich 4.0.1 it did, after three files, until the app was opened again.
import 'dart:async';
import 'dart:io';

import 'package:drift/drift.dart' hide isNotNull, isNull;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:immich_mobile/data/db/main/database.dart';
import 'package:immich_mobile/domain/services/store.service.dart';
import 'package:immich_mobile/infrastructure/repositories/settings.repository.dart';
import 'package:immich_mobile/infrastructure/repositories/store.repository.dart';
import 'package:immich_mobile/platform/connectivity_api.g.dart';
import 'package:immich_mobile/repositories/upload.repository.dart';
import 'package:immich_mobile/services/foreground_upload.service.dart';
import 'package:mocktail/mocktail.dart';

import '../api.mocks.dart';
import '../fixtures/asset.stub.dart';
import '../infrastructure/repository.mock.dart';
import '../mocks/asset_entity.mock.dart';
import '../repository.mocks.dart';
import '../service.mocks.dart';

void main() {
  test('a cancelled backup does not stop the backup that replaced it', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    final db = Drift(DatabaseConnection(NativeDatabase.memory(), closeStreamsSynchronously: true));
    await StoreService.init(storeRepository: StoreRepository(db));
    await SettingsRepository.ensureInitialized(db);
    registerFallbackValue(File('file'));
    registerFallbackValue(<String, String>{});
    registerFallbackValue(LocalAssetStub.image1);

    final uploads = MockUploadRepository();
    final storage = MockStorageRepository();
    final backup = MockBackupRepository();
    final network = MockConnectivityApi();
    final media = MockAssetMediaRepository();
    final assets = MockAssetService();
    final entity = MockAssetEntity();
    final photos = [for (var i = 0; i < 10; i++) LocalAssetStub.image1.copyWith(id: 'photo-$i')];

    when(() => entity.isLivePhoto).thenReturn(false);
    when(() => assets.getLocalAsset(any())).thenAnswer((_) async => null);
    when(() => assets.stackEditedUpload(any(), any(), any())).thenAnswer((_) async {});
    when(() => backup.markIfUnsupported(any(), any())).thenAnswer((_) async => false);
    when(() => backup.getCandidates(any())).thenAnswer((_) async => photos);
    when(() => network.getCapabilities()).thenAnswer((_) async => [NetworkCapability.wifi, NetworkCapability.unmetered]);
    when(() => storage.clearCache()).thenAnswer((_) async {});
    when(() => storage.getAssetEntityForAsset(any())).thenAnswer((_) async => entity);
    when(() => storage.isAssetAvailableLocally(any())).thenAnswer((_) async => true);
    when(() => storage.getFileForAsset(any())).thenAnswer((_) async => File('/path/photo.jpg'));
    when(() => media.getOriginalFilename(any())).thenAnswer((_) async => 'photo.jpg');

    final first = Completer<void>();
    final second = Completer<void>();
    when(
      () => uploads.uploadFile(
        file: any(named: 'file'),
        originalFileName: any(named: 'originalFileName'),
        fields: any(named: 'fields'),
        cancelToken: any(named: 'cancelToken'),
        onProgress: any(named: 'onProgress'),
        logContext: any(named: 'logContext'),
      ),
    ).thenAnswer((call) async {
      if (call.namedArguments[#cancelToken] == first) {
        // A slow phone notices the cancel only after the second backup has started.
        await first.future;
        await Future<void>.delayed(const Duration(milliseconds: 60));
        return UploadResult.cancelled();
      }
      await Future<void>.delayed(const Duration(milliseconds: 100));
      return UploadResult.success(remoteAssetId: 'remote');
    });

    final service = ForegroundUploadService(uploads, storage, backup, network, media, assets);
    final done = <String>{};

    final cancelled = service.uploadCandidates('user', first);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    first.complete();
    await service.uploadCandidates('user', second, callbacks: UploadCallbacks(onSuccess: (id, _) => done.add(id)));
    await cancelled;

    expect(done, hasLength(photos.length));
    await db.close();
  });
}

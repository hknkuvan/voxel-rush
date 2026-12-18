# Voxel Rush — Expo / EAS ile TestFlight Yayın Rehberi

Expo + EAS projesi `mobile/` klasöründe kuruldu ve `@hakankuvan1/voxel-rush` projesine bağlandı:
- **Expo Projesi:** `https://expo.dev/accounts/hakankuvan1/projects/voxel-rush`
- **Bundle ID:** `com.hakankuvan.voxelrush`
- **Çevrimdışı Oyun Paketi:** `npm run build` çalıştırıldığında `mobile/gameHtml.js` otomatik güncellenir (`WKWebView` + `localStorage` kalıcı depolama destekli).
- **App Store İkonu:** 1024×1024 alfa kanalsız RGB PNG (`mobile/assets/icon.png`) ve splash (`mobile/assets/splash-icon.png`) hazır.
- **Export Compliance:** `ITSAppUsesNonExemptEncryption: false` tanımlı (TestFlight'ta takılmadan direkt testçilere açılır).

## İlk TestFlight Gönderimi (Tek Komut)

Apple Developer girişi ve 2FA doğrulaması etkileşimli terminal gerektirdiği için, ilk seferde kendi terminalinde şu iki komutu çalıştır:

```powershell
cd "C:\Users\Hakan KUVAN\.t3\scratch\2026-12-18-core-setup-three-layer-setup-27c1e319\mobile"
eas build --platform ios --profile production --auto-submit
```

EAS senden sırayla:
1. Apple ID girişi + 6 haneli 2FA kodunu isteyecek.
2. Distribution Certificate ve Provisioning Profile'ı otomatik oluşturup Expo sunucusuna kaydedecek.
3. Expo bulut macOS sunucusunda `.ipa` dosyasını derleyip `--auto-submit` ile doğrudan **TestFlight**'a yükleyecek.

## Sonraki Güncellemeler

Oyun kodunda değişiklik yaptıktan sonra:
```powershell
npm run build
cd mobile
eas build --platform ios --profile production --auto-submit --non-interactive
```

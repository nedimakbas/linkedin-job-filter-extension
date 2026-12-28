# LinkedIn Uygun İlan Asistanı (Chrome Extension — Manifest V3)

LinkedIn **Jobs (İş İlanları)** sekmesine girdiğinizde otomatik olarak **en fazla 1 haftalık** ilanları **yeni yayınlanandan eskiye doğru** getiren ve çalıştırıldığında doğrudan LinkedIn sayfasına müdahale ederek eski/uygunsuz ilanları gizleyip kalanları CV özetinize göre puanlayan Chrome eklentisi.

## Öne Çıkan Özellikler

- **Otomatik Max 1 Hafta + En Yeni (`Jobs` Sekmesi):** LinkedIn'de `/jobs/` veya `/jobs/search` sayfasına girdiğinizde otomatik olarak `f_TPR=r604800` (en fazla 1 hafta; daha kısa 24 saat / 1 saat seçimlerini korur) ve `sortBy=DD` (En Yeni) parametrelerini uygular.
- **Doğrudan LinkedIn Sayfasına Müdahale (DOM Filtreleme & Sıralama):**
  - LinkedIn'in sol ilan listesindeki **1 haftadan eski** kartları (tarihi gizlenen eski *"Tanıtılan / Promoted"* ilanlar dahil) doğrudan sayfada gizler.
  - Kalan kartları LinkedIn'in React/Ember tıklama ve başvuru mekanizmasını bozmadan (CSS Flexbox `order` ile) **yeni yayınlanandan eskiye doğru** yeniden sıralar.
  - **Gemini AI Filtreleme (`gemini-3.5-flash-lite` / seçilebilir model):** CV özetinizle uyumsuz ilanları gizler, size uygun ilan kartlarının tepesine **Yayın Süresi + `%XX Uyum` + kısa gerekçe + `× Gizle`** şeridi ekler.
  - Listenin en üstüne sabitlenen kontrol çubuğuyla tek tıkla **`Gizlenenleri Göster`** veya **`Sıfırla`** yapılabilir.
- **AI'sız Anında Tarih Sıralama:** API çağrısı yapmadan tek tıkla yalnızca 1 haftadan eski ilanları gizleyip sayfayı **Yeni → Eski** düzenleyebilirsiniz.
- **Tüm Başvuru Türlerini Kapsar:** Hem **Kolay Başvuru (Easy Apply)** hem de şirket web sitesinden yapılan normal başvuruları eşit şekilde listeler.
- **Yan Panel (Side Panel) Desteği:** Üstteki **Yan Panelde Aç** butonuyla eklentiyi Chrome'un sağ kenarına sabitleyebilirsiniz.

## Gizlilik ve Güvenlik

- **API Anahtarı Kodda Tutulmaz:** Gemini API anahtarınız, kısa CV özetiniz ve gizlediğiniz ilan ID'leri yalnızca kendi tarayıcınızda `chrome.storage.local` üzerinde saklanır; hiçbir harici sunucuya veya GitHub deposuna kaydedilmez.
- **Otomatik Başvuru / Bot Davranışı Yoktur:** Eklenti otomatik başvuru göndermez, form doldurmaz veya arka planda rastgele sayfa gezmez; yalnızca açık sayfadaki görünür ilan kartlarını filtreleyip sıralamanıza yardımcı olur.

## Proje Yapısı

```text
├── manifest.json   # Manifest V3 yapılandırması (activeTab, scripting, storage, sidePanel)
├── content.js      # Jobs sekmesi SPA takipçisi, kart okuyucu ve doğrudan DOM sıralama/filtreleme
├── popup.html      # Popup & Yan Panel kullanıcı arayüzü
├── popup.js        # chrome.storage.local ayarları, Gemini REST API eşleştirme ve sayfa yönetimi
└── README.md       # Kurulum ve kullanım dokümantasyonu
```

## Kurulum (Chrome)

1. Bu depoyu klonlayın veya ZIP olarak indirin:
   ```bash
   git clone https://github.com/nedimakbas/linkedin-job-filter-extension.git
   ```
2. Google Chrome adres çubuğuna `chrome://extensions` yazın.
3. Sağ üstten **Geliştirici modu (Developer mode)** seçeneğini aktif edin.
4. Sol üstteki **Paketlenmemiş öğe yükle (Load unpacked)** butonuna tıklayıp proje klasörünü seçin.

## Kullanım

1. Eklenti ikonuna tıklayıp **Ayarlar ve Kısa CV** bölümünden kendi [Google AI Studio](https://aistudio.google.com/apikey) Gemini API anahtarınızı ve kısa CV özetinizi girip **Ayarları Kaydet** butonuna basın.
2. LinkedIn'de **Jobs (İş İlanları)** sekmesine geçin (veya eklentideki kısa unvan butonlarıyla arama açın).
3. **Sayfayı Filtrele & Sırala (Max 1 Hafta + AI Uyum)** veya **Sadece Tarih Filtrele & Sırala (Anında)** butonuna tıklayarak açık LinkedIn sayfasını doğrudan düzenleyin.

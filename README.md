# 主恢復信息文字閱讀（message-reader）

把 PDF、Word（.docx）、TXT、網頁檔、照片或網址裏的信息，去掉原本的格式，照 LSM 綱目規則重新排版成好讀的網頁。

- 綱目：壹 → 一 → 1. → a. 分層懸掛縮排，大點用楷體粗體，經節出處用暗紅色（#8B1E1E）
- 信息：篇序、篇題置中楷體，小標置中，段落首行縮排兩字（參考生命讀經網頁）
- 職事用字（着、裏、甚麼、彀、召會…）可在閱讀頁切換
- 閱讀工具：A−／A＋、明體／楷體、繁／簡、四種底色、行距、目錄、每個小標的錨點連結
- 校對文字、複製全文、下載 TXT、下載單檔閱讀頁、列印／存成 PDF；從網址讀的信息可以分享連結（`?url=`）
- 書架存在使用者自己的瀏覽器裏；可安裝到手機主畫面（PWA），離線可讀

## 排版規則的來源
`js/outline-parse.js`、`js/doc.js`、`js/zh-cap-num.js`、`js/point-label.js`、`js/zh-refs.js`、`js/books.js`、`js/text.js`、`js/outline-nav.js`、`js/docx-read.js`、`js/verse-color.js` 與 `css/app.css` 的 `.d-*` 樣式，複製自 [recovery-transcript](https://github.com/isaiahovercomer/recovery-transcript) v0.41.0（主恢復信息逐字稿與會議記錄生成器），之後各自維護。

## 內建 OCR
掃描的 PDF 與照片用 [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js)（`@paddleocr/paddleocr-js` 0.4.2，Apache-2.0）在瀏覽器裏辨識，PP-OCRv5 mobile 模型（繁體、簡體、英文）。
- `vendor/ocr/paddleocr.mjs`：用 esbuild 打包的 SDK（含 OpenCV.js、onnxruntime-web）
- `vendor/ocr/ort-wasm-simd-threaded.*`：onnxruntime-web 1.31.1（MIT）
- `models/*.tar`：PaddleOCR 官方 PP-OCRv5_mobile_det／rec ONNX 模型（Apache-2.0）
第一次辨識約下載 45MB，之後由 Service Worker 快取。圖片不會上傳。

## 網址讀取
透過 [r.jina.ai](https://r.jina.ai) 取得網頁正文（允許跨網域讀取）。

## 其他第三方
pdf.js（Apache-2.0）、opencc-js（MIT）。

## 版本
版本號在 `js/version.js`、`version.json`、`sw.js`（`VER`）與 `index.html` 頁尾，每次改版一起更新。

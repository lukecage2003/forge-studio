# Models shipped with Forge

## forge-panels-1024.onnx
- Source: https://huggingface.co/Gunnm92/comic-panel-bubble-detection-yolo13n (`onnx/yolo13n_panel-bubble_det_1024_op18.onnx`)
- Licence: Apache-2.0
- Content: YOLOv13n detector, 2 classes (0 = panel, 1 = speech bubble), 1024×1024 letterboxed RGB input /255, output `[1, 6, N]` (cx, cy, w, h, two class scores).
- Unchanged copy, renamed.

## ocr-det-v3.onnx
- Source: https://huggingface.co/monkt/paddleocr-onnx (`detection/v3/det.onnx`), conversion of PaddleOCR PP-OCRv3 mobile text detection (https://github.com/PaddlePaddle/PaddleOCR)
- Licence: Apache-2.0
- Content: DB text-line detector, RGB input normalised with ImageNet mean/std, sides multiple of 32, output a text probability map of the same size.
- Unchanged copy, renamed.

## ocr-rec-en-v5.onnx + ocr-rec-en-v5.txt
- Source: https://huggingface.co/PaddlePaddle/en_PP-OCRv5_mobile_rec_onnx (`inference.onnx`, dictionary taken from `inference.yml`)
- Licence: Apache-2.0
- Content: PP-OCRv5 English text-line recogniser, input `[1, 3, 48, W]` normalised to −1..1, CTC output over the dictionary (index 0 = blank, last = space).
- Unchanged copy, renamed; the dictionary is the `character_dict` list, one character per line.

## lama-512.onnx
- Source: https://github.com/advimman/lama (« big-lama » weights, TorchScript copy published at https://github.com/Sanster/models/releases/tag/add_big_lama, SHA-256 `344c77bbcb158f17dd143070d1e789f38a66c04202311ae3a258ef66667a9ea9`)
- Licence: Apache-2.0
- Content: picture completion, inputs `image` `[1, 3, 512, 512]` RGB 0..1 and `mask` `[1, 1, 512, 512]` (1 = to redraw), output `output` of the picture's size, unchanged outside the mask.
- Changed: converted to ONNX for this size, batch normalisation merged into the convolutions, Fourier transforms written as matrix products (so that a graphics card runs them), weights stored in 8 bits except the first and last layers.

## comic-balloons-640.onnx
- Source: https://huggingface.co/ogkalu/comic-text-and-bubble-detector (`detector-v4-s_int8.onnx`), the detector of https://github.com/ogkalu2/comic-translate
- Licence: Apache-2.0
- Content: RT-DETR-v2 detector trained on about 11,000 manga, webtoon and Western pages. Inputs `images` `[N, 3, 640, 640]` (page resized without keeping its shape, RGB 0..1) and `orig_target_sizes` `[N, 2]` (width, height); outputs `labels` (0 = balloon, 1 = text in a balloon, 2 = text outside: captions, sound effects), `boxes` (x1, y1, x2, y2), `scores`.
- Unchanged copy, renamed.

## silero-vad-v5.onnx
- Source: https://github.com/snakers4/silero-vad (v5), copy distributed by https://github.com/ricky0123/vad (`@ricky0123/vad-web` 0.0.31)
- Licence: MIT (Silero), ISC (vad-web)
- Content: probability that someone speaks, 512 samples at 16 kHz after 64 samples of context, state `[2, 1, 128]`.
- Unchanged copy, renamed.

## comic-bodies-576.onnx
- Source: https://huggingface.co/forkger/manga-panel-rfdetr (`manga-panel-rfdetr-med-576.onnx`), Manga Panel Detector (RF-DETR-Medium), Copyright 2026 forkger, a fine-tune of RF-DETR by Roboflow (https://github.com/roboflow/rf-detr), trained on the Manga109-s dataset (http://www.manga109.org/)
- Licence: Apache-2.0
- Content: detector of panels (1), texts (2) and characters (3) on a page; input `input` `[1, 3, 576, 576]` RGB with ImageNet mean/std (page resized without keeping its shape), outputs `dets` `[1, 300, 4]` (cx, cy, w, h, shares of the page) and `labels` `[1, 300, 5]` (scores before the sigmoid).
- Changed: weights of the matrix products stored in 8 bits (dynamic quantisation of onnxruntime). Forge reads the characters only.

## gaze-head.onnx
- Source: Gaze-LLE (https://github.com/fkryan/gazelle), ViT-B/14 checkpoint, Copyright (c) 2024 Fiona Ryan
- Licence: MIT
- Content: where someone looks. Inputs `features` `[1, 1024, 768]` (the patches of DINOv2 base, 448×448 picture) and `heads` `[faces, 1024, 1]` (the cells each face covers), output `heatmap` `[faces, 64, 64]`.
- Changed: converted to ONNX, the picture encoder taken out. Forge downloads that part at first use: DINOv2 base (Meta, Apache-2.0), 4 bits copy of https://huggingface.co/onnx-community/dinov2-base-ONNX, unchanged.

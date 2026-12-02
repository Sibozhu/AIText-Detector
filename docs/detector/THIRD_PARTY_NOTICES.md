# Third-party notices

The extension bundles these runtime dependencies. Each keeps its upstream license.

| Component | License | Included notices |
| --- | --- | --- |
| ONNX Runtime Web | MIT | [Microsoft license](LICENSES/ONNX-Runtime-MIT.txt) and [upstream third-party notices](LICENSES/ONNX-Runtime-ThirdPartyNotices.txt) |
| Hugging Face Tokenizers for JS | Apache-2.0 | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| Mozilla Readability | Apache-2.0 | [Readability attribution](LICENSES/Readability.txt) and [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| PDF.js (`pdfjs-dist`) | Apache-2.0 | [Apache License 2.0](LICENSES/Apache-2.0.txt) |
| Adobe CMap resources, shipped with PDF.js for CJK PDFs | BSD-3-Clause | [Adobe CMap license](LICENSES/Adobe-CMaps.txt) |

## Detection model

The extension includes an ONNX inference graph with external parameter references, a download manifest, and an original self-test fixture. On first use, Chrome downloads the model parameters and tokenizer directly from repositories maintained by the model publisher and its mirror. The downloaded files are the half-precision browser files: [Hugging Face](https://huggingface.co/chengli-thu/laya-multilingual-zh-ai-detector-fp16), [ModelScope](https://modelscope.cn/models/LuoTuo2023/laya-multilingual-zh-ai-detector-fp16). They are generated from the original model: [Hugging Face model card](https://huggingface.co/chengli-thu/laya-multilingual-zh-ai-detector), [ModelScope model card](https://modelscope.cn/models/LuoTuo2023/laya-multilingual-zh-ai-detector).

The fine-tuned detector is based on `convaiinnovations/laya-multilingual`, whose model card lists Apache-2.0. The model and tokenizer retain the terms set by their upstream publishers. The project's MIT license covers the original extension code. [Base model card](https://huggingface.co/convaiinnovations/laya-multilingual).

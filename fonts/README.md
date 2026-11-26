# 信的字體

| 代號 | 字體 | 來源 | 授權 |
|---|---|---|---|
| wenkai | 霞鶩文楷 TC（LXGW WenKai TC） | Google Fonts | SIL OFL 1.1 |
| huninn | 粉圓（Huninn） | Google Fonts | SIL OFL 1.1 |
| luoyan（畫面名稱：纖細手寫） | 原字體：辰宇落雁體 2.0 Thin | github.com/Chenyu-otf/chenyuluoyan_thin | SIL OFL 1.1（`luoyan/OFL.txt`） |
| naikai（畫面名稱：工整手寫） | 原字體：內海字體 Regular-Lite | github.com/max32002/naikaifont | SIL OFL 1.1（`naikai/OFL.txt`） |

自架的兩種字體用 `tools/split-fonts.py` 切成小塊 woff2（`slices.json` 記錄每塊的 unicode-range），網頁只下載一封信用到的字所在的小塊。切小塊屬於修改，依 OFL 不能沿用保留字體名稱（Reserved Font Name），所以網頁裡改叫「纖細手寫」（LL Thin Hand）、「工整手寫」（LL Neat Hand），只在這裡註明原字體出處。

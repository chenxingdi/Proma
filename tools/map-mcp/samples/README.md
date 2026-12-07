# 地图 MCP 返回样本说明

采集时间：2026-12-07。来源：Proma 工作区已配置的高德地图 MCP（amap-maps）。

- 样本均已检查，不含 API Key / Token 等敏感信息。
- `maps_geo.json`、`maps_search_detail.json`、`maps_regeocode.json`、`maps_ip_location.json` 为原始返回原样保存。
- `maps_text_search.json`、`maps_around_search.json` 原始返回各含约 20 个 POI 及大量图片链接；为控制体积，保留前 5 个 POI 并省略 `photos` 字段，其余字段结构与原始一致。这两个工具的 POI 中本身不含坐标字段，省略不影响坐标相关结论。
- OSM MCP 未在当前工作区安装，未采集样本。

## 坐标字段速查

| 工具 | 是否直接带坐标 | 字段与格式 |
| --- | --- | --- |
| `maps_geo` | 是 | `location`: `"经度,纬度"` 字符串（GCJ-02） |
| `maps_search_detail` | 是 | `location`: `"经度,纬度"` 字符串（GCJ-02） |
| `maps_text_search` | 否 | 只有 `id`/`name`/`address`/`typecode`/`photos`；需再用 `id` 调 `maps_search_detail` |
| `maps_around_search` | 否 | 同上 |
| `maps_regeocode` | 否 | 只返回省/市/区文本 |
| `maps_ip_location` | 否 | 境外 IP 返回空数组 |

## 路线折线（2026-12-07 补充）

高德 MCP 的路径规划工具（驾车/步行/骑行/公交）**不返回道路折线**，只有文字指令和距离。
但高德 Web 服务 `restapi.amap.com/v3/direction/driving?extensions=all` 在每个 `step.polyline`
返回明文折线（`"经度,纬度;经度,纬度;..."`，无需压缩解码）。金华→周口驾车共 105 个 step、
约 6953 个点。`map` 服务据此在服务端取折线并返回给渲染器画线；该能力需要环境变量
`AMAP_MAPS_API_KEY`（从 MCP 卡片安全配置，不写入本仓库任何文件）。

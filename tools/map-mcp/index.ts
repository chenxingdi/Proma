/**
 * 地图 MCP 服务 — show_map
 *
 * 只做输入校验，并把标记点原样包装成 Proma 地图卡片可识别的 JSON 返回。
 * 经纬度须由模型从高德 / OpenStreetMap 的地理编码或地点搜索结果中读取。
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({ name: 'map', version: '0.1.0' })

server.registerTool(
  'show_map',
  {
    description: '在对话中显示地图并标出地点。经纬度必须来自高德或 OpenStreetMap 的地理编码、地点搜索/详情工具的返回结果，不要凭记忆填写。注意高德返回的位置是"经度,纬度"（经度在前），填入时 lng 是第一个数，lat 是第二个数。高德坐标的 crs 填 gcj02；OpenStreetMap / Nominatim 的坐标是 wgs84。同一次调用里混用两种来源时，在每个标记点上单独填 crs。',
    inputSchema: {
      title: z.string().optional(),
      crs: z.enum(['gcj02', 'wgs84']).default('gcj02'),
      markers: z.array(z.object({
        name: z.string(),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        note: z.string().optional(),
        crs: z.enum(['gcj02', 'wgs84']).optional(),
      })).min(1).max(50),
    },
  },
  async ({ title, crs, markers }) => ({
    content: [{ type: 'text' as const, text: JSON.stringify({ type: 'proma-map', title, crs, markers }) }],
  }),
)

await server.connect(new StdioServerTransport())

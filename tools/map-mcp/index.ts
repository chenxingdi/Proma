/**
 * 地图 MCP 服务 — show_map
 *
 * 校验输入并包装成 Proma 地图卡片可识别的 JSON 返回。
 * 可选路线：服务端用高德路线 API 取折线，Key 从环境变量 AMAP_MAPS_API_KEY 读取，
 * 不写入代码或任何提交文件。
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({ name: 'map', version: '0.2.0' })

type TravelMode = 'driving' | 'walking' | 'bicycling'

interface RouteLeg {
  /** 高德明文折线："经度,纬度;..." */
  polyline: string
  distance: number
  duration: number
}

/** 调用高德路线 API 取折线；失败返回 null（退化为纯标记点地图） */
async function fetchAmapRoute(
  origin: string,
  destination: string,
  mode: TravelMode,
): Promise<RouteLeg | null> {
  const key = process.env.AMAP_MAPS_API_KEY
  if (!key) return null

  const endpoint = mode === 'driving'
    ? 'https://restapi.amap.com/v3/direction/driving'
    : mode === 'walking'
      ? 'https://restapi.amap.com/v3/direction/walking'
      : 'https://restapi.amap.com/v3/bicycle'

  const params = new URLSearchParams({ origin, destination, key, output: 'json' })
  if (mode === 'driving') params.set('extensions', 'all')

  try {
    const response = await fetch(`${endpoint}?${params.toString()}`)
    if (!response.ok) return null
    const data = await response.json() as {
      status?: string
      route?: {
        paths?: Array<{
          distance?: string
          duration?: string
          steps?: Array<{ polyline?: string }>
        }>
      }
      data?: {
        paths?: Array<{
          distance?: number
          duration?: number
          steps?: Array<{ polyline?: string }>
        }>
      }
    }
    // 骑行接口无 status 字段，统一靠 paths 判断是否有有效路线
    const paths = data.route?.paths ?? data.data?.paths
    const path = paths?.[0]
    if (!path) return null
    const steps = path.steps ?? []
    const polylines: string[] = []
    for (const step of steps) {
      if (typeof step.polyline === 'string' && step.polyline.length > 0) polylines.push(step.polyline)
    }
    if (polylines.length === 0) return null
    return {
      polyline: polylines.join(';'),
      distance: Number(path.distance) || 0,
      duration: Number(path.duration) || 0,
    }
  } catch {
    return null
  }
}

server.registerTool(
  'show_map',
  {
    description: '在对话中显示地图并标出地点，可沿道路画出路线。经纬度必须来自高德地理编码/地点搜索/详情工具的返回结果，不要凭记忆填写。高德返回的位置是"经度,纬度"（经度在前），填入时 lng 是第一个数，lat 是第二个数，crs 填 gcj02。要画路线时传 route，起终点用高德返回的原始"经度,纬度"字符串，服务端会自行取折线；不要自己搬运大量坐标点。',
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
      route: z.object({
        origin: z.string().describe('起点，高德原始"经度,纬度"字符串'),
        destination: z.string().describe('终点，高德原始"经度,纬度"字符串'),
        mode: z.enum(['driving', 'walking', 'bicycling']).default('driving'),
      }).optional(),
    },
  },
  async ({ title, crs, markers, route }) => {
    let routePayload: Record<string, unknown> | undefined
    if (route) {
      const leg = await fetchAmapRoute(route.origin, route.destination, route.mode)
      if (leg) {
        routePayload = {
          polyline: leg.polyline,
          crs: 'gcj02',
          distance: leg.distance,
          duration: leg.duration,
          mode: route.mode,
        }
      }
    }
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          type: 'proma-map',
          title,
          crs,
          markers,
          ...(routePayload ? { route: routePayload } : {}),
        }),
      }],
    }
  },
)

await server.connect(new StdioServerTransport())

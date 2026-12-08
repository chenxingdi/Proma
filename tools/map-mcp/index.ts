/**
 * 地图 MCP 服务
 *
 * 在 Proma 中把高德官方 MCP 的全部工具与地图卡片能力合并为单一 MCP：
 * - show_map：把地点/路线包装成 Proma 地图卡片可识别的 JSON。
 * - 其余 maps_* 工具：对齐 @amap/amap-maps-mcp-server 的工具名与返回结构。
 *
 * 所有高德接口统一从环境变量 AMAP_MAPS_API_KEY 读取 Key，
 * 不写入代码或任何提交文件。
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({ name: 'amap-maps', version: '0.3.0' })

const AMAP_KEY = process.env.AMAP_MAPS_API_KEY ?? ''

type TravelMode = 'driving' | 'walking' | 'bicycling'

interface RouteLeg {
  /** 高德明文折线："经度,纬度;..." */
  polyline: string
  distance: number
  duration: number
}

/** 高德接口返回的数据都带 status，骑行等少数接口用 errcode，这里只描述用到的形状。 */
interface AmapResponse {
  status?: string
  errcode?: number
  info?: string
  infocode?: string
  regeocode?: {
    addressComponent: {
      province: string
      city: string
      district: string
    }
  }
  geocodes?: Array<Record<string, string>>
  province?: string
  city?: string
  adcode?: string
  rectangle?: string
  forecasts?: Array<{ city: string; casts: unknown[] }>
  pois?: Array<Record<string, unknown> & { photos?: unknown[] }>
  suggestion?: {
    keywords?: string
    ciytes?: Array<{ name: string }>
  }
  route?: {
    origin?: string
    destination?: string
    distance?: string
    paths?: Array<{
      path?: string
      distance?: string
      duration?: string
      steps?: AmapStep[]
    }>
    transits?: Array<{
      duration?: string
      walking_distance?: string
      segments?: AmapTransitSegment[]
    }>
  }
  data?: {
    origin?: string
    destination?: string
    paths?: Array<{
      distance?: number
      duration?: number
      steps?: AmapStep[]
    }>
  }
  results?: Array<{
    origin_id?: string
    dest_id?: string
    distance?: string
    duration?: string
  }>
}

interface AmapStep {
  instruction?: string
  road?: string
  distance?: string
  duration?: string
  orientation?: string
  path?: string
  action?: string
  assistant_action?: string
}

interface AmapTransitSegment {
  walking?: {
    origin?: string
    destination?: string
    distance?: string
    duration?: string
    steps?: AmapStep[]
  }
  bus?: {
    buslines?: Array<{
      name?: string
      departure_stop?: { name?: string }
      arrival_stop?: { name?: string }
      distance?: string
      duration?: string
      via_stops?: Array<{ name?: string }>
    }>
  }
  entrance?: { name?: string }
  exit?: { name?: string }
  railway?: { name?: string; trip?: string }
}

/** 统一的文本返回：对齐高德 MCP 的输出结构。 */
function amapText(obj: unknown): { content: Array<{ type: 'text'; text: string }>; isError: boolean } {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }], isError: false }
}

/** 统一的错误返回。 */
function amapError(prefix: string, data: AmapResponse): { content: Array<{ type: 'text'; text: string }>; isError: boolean } {
  return {
    content: [{ type: 'text', text: `${prefix}: ${data.info ?? data.infocode ?? ''}` }],
    isError: true,
  }
}

/** 调用高德 REST API，自动附加 Key 与来源标识。 */
async function callAmap(url: URL): Promise<AmapResponse> {
  url.searchParams.append('key', AMAP_KEY)
  url.searchParams.append('source', 'ts_mcp')
  const response = await fetch(url.toString())
  return (await response.json()) as AmapResponse
}

/** 取路线步骤的精简字段。 */
function mapSteps(steps: AmapStep[] | undefined, withPath: boolean): Array<Record<string, unknown>> {
  return (steps ?? []).map((step) => ({
    instruction: step.instruction,
    road: step.road,
    distance: step.distance,
    orientation: step.orientation,
    duration: step.duration,
    ...(withPath && step.path ? { path: step.path } : {}),
  }))
}

/** 取 POI 的精简字段。 */
function mapPois(pois: Array<Record<string, unknown> & { photos?: unknown[] }> | undefined): Array<Record<string, unknown>> {
  return (pois ?? []).map((poi) => ({
    id: poi.id,
    name: poi.name,
    address: poi.address,
    typecode: poi.typecode,
    photos: poi.photos && poi.photos.length > 0 ? poi.photos[0] : undefined,
  }))
}

/** 调用高德路线 API 取折线；失败返回 null（show_map 退化为纯标记点地图）。 */
async function fetchAmapRoute(
  origin: string,
  destination: string,
  mode: TravelMode,
): Promise<RouteLeg | null> {
  if (!AMAP_KEY) return null

  const endpoint = mode === 'driving'
    ? 'https://restapi.amap.com/v3/direction/driving'
    : mode === 'walking'
      ? 'https://restapi.amap.com/v3/direction/walking'
      : 'https://restapi.amap.com/v4/direction/bicycling'

  const params = new URLSearchParams({ origin, destination, key: AMAP_KEY, output: 'json' })
  if (mode === 'driving') params.set('extensions', 'all')

  try {
    const response = await fetch(`${endpoint}?${params.toString()}`)
    if (!response.ok) return null
    const data = (await response.json()) as AmapResponse
    const paths = data.route?.paths ?? data.data?.paths
    const path = paths?.[0]
    if (!path) return null
    const polylines: string[] = []
    for (const step of path.steps ?? []) {
      if (typeof step.path === 'string' && step.path.length > 0) polylines.push(step.path)
      // 驾车/步行：steps[].polyline 为每段折线；骑行：steps[].path 为坐标数组对象。
      const stepPolyline = (step as unknown as { polyline?: string }).polyline
      if (typeof stepPolyline === 'string' && stepPolyline.length > 0) polylines.push(stepPolyline)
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

// ===== show_map：Proma 地图卡片 =====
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
          // 新通用显示层协议：kind: 'map'；旧 proma-map 仍被渲染端识别以兼容历史会话
          type: 'proma-display',
          version: 1,
          kind: 'map',
          title,
          data: {
            crs,
            markers,
            ...(routePayload ? { route: routePayload } : {}),
          },
        }),
      }],
    }
  },
)

// ===== 以下为合并进来的官方高德 MCP 全部工具 =====
server.registerTool(
  'maps_regeocode',
  {
    description: '将一个高德经纬度坐标转换为行政区划地址信息',
    inputSchema: { location: z.string().describe('经纬度') },
  },
  async ({ location }) => {
    const url = new URL('https://restapi.amap.com/v3/geocode/regeo')
    url.searchParams.append('location', location)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('RGeocoding failed', data)
    const component = data.regeocode?.addressComponent
    return amapText({ provice: component?.province, city: component?.city, district: component?.district })
  },
)

server.registerTool(
  'maps_geo',
  {
    description: '将详细的结构化地址转换为经纬度坐标。支持对地标性名胜景区、建筑物名称解析为经纬度坐标',
    inputSchema: {
      address: z.string().describe('待解析的结构化地址信息'),
      city: z.string().optional().describe('指定查询的城市'),
    },
  },
  async ({ address, city }) => {
    const url = new URL('https://restapi.amap.com/v3/geocode/geo')
    url.searchParams.append('address', address)
    if (city) url.searchParams.append('city', city)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Geocoding failed', data)
    const res = (data.geocodes ?? []).map((geo) => ({
      country: geo.country,
      province: geo.province,
      city: geo.city,
      citycode: geo.citycode,
      district: geo.district,
      street: geo.street,
      number: geo.number,
      adcode: geo.adcode,
      location: geo.location,
      level: geo.level,
    }))
    return amapText({ return: res })
  },
)

server.registerTool(
  'maps_ip_location',
  {
    description: 'IP 定位根据用户输入的 IP 地址，定位 IP 的所在位置',
    inputSchema: { ip: z.string().describe('IP地址') },
  },
  async ({ ip }) => {
    const url = new URL('https://restapi.amap.com/v3/ip')
    url.searchParams.append('ip', ip)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('IP Location failed', data)
    return amapText({ province: data.province, city: data.city, adcode: data.adcode, rectangle: data.rectangle })
  },
)

server.registerTool(
  'maps_weather',
  {
    description: '根据城市名称或者标准adcode查询指定城市的天气',
    inputSchema: { city: z.string().describe('城市名称或者adcode') },
  },
  async ({ city }) => {
    const url = new URL('https://restapi.amap.com/v3/weather/weatherInfo')
    url.searchParams.append('city', city)
    url.searchParams.append('extensions', 'all')
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Get weather failed', data)
    const forecast = data.forecasts?.[0]
    return amapText({ city: forecast?.city, forecasts: forecast?.casts })
  },
)

server.registerTool(
  'maps_search_detail',
  {
    description: '查询关键词搜或者周边搜获取到的POI ID的详细信息',
    inputSchema: { id: z.string().describe('关键词搜或者周边搜获取到的POI ID') },
  },
  async ({ id }) => {
    const url = new URL('https://restapi.amap.com/v3/place/detail')
    url.searchParams.append('id', id)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Get poi detail failed', data)
    const poi = data.pois?.[0] as (Record<string, unknown> & {
      id?: string
      name?: string
      location?: string
      address?: string
      business_area?: string
      cityname?: string
      type?: string
      alias?: string
      photos?: unknown[]
      biz_ext?: Record<string, unknown>
    }) | undefined
    if (!poi) return amapError('Get poi detail failed', data)
    return amapText({
      id: poi.id,
      name: poi.name,
      location: poi.location,
      address: poi.address,
      business_area: poi.business_area,
      city: poi.cityname,
      type: poi.type,
      alias: poi.alias,
      photos: poi.photos && poi.photos.length > 0 ? poi.photos[0] : undefined,
      ...poi.biz_ext,
    })
  },
)

server.registerTool(
  'maps_bicycling',
  {
    description: '骑行路径规划用于规划骑行通勤方案，规划时会考虑天桥、单行线、封路等情况。最大支持 500km 的骑行路线规划',
    inputSchema: {
      origin: z.string().describe('出发点经纬度，坐标格式为：经度，纬度'),
      destination: z.string().describe('目的地经纬度，坐标格式为：经度，纬度'),
    },
  },
  async ({ origin, destination }) => {
    const url = new URL('https://restapi.amap.com/v4/direction/bicycling')
    url.searchParams.append('origin', origin)
    url.searchParams.append('destination', destination)
    const data = await callAmap(url)
    if (data.errcode !== 0) return amapError('Direction bicycling failed', data)
    return amapText({
      data: {
        origin: data.data?.origin,
        destination: data.data?.destination,
        paths: (data.data?.paths ?? []).map((path) => ({
          distance: path.distance,
          duration: path.duration,
          steps: mapSteps(path.steps, false),
        })),
      },
    })
  },
)

server.registerTool(
  'maps_direction_walking',
  {
    description: '步行路径规划 API 可以根据输入起点终点经纬度坐标规划100km 以内的步行通勤方案，并且返回通勤方案的数据',
    inputSchema: {
      origin: z.string().describe('出发点经度，纬度，坐标格式为：经度，纬度'),
      destination: z.string().describe('目的地经度，纬度，坐标格式为：经度，纬度'),
    },
  },
  async ({ origin, destination }) => {
    const url = new URL('https://restapi.amap.com/v3/direction/walking')
    url.searchParams.append('origin', origin)
    url.searchParams.append('destination', destination)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Direction Walking failed', data)
    return amapText({
      route: {
        origin: data.route?.origin,
        destination: data.route?.destination,
        paths: (data.route?.paths ?? []).map((path) => ({
          distance: path.distance,
          duration: path.duration,
          steps: mapSteps(path.steps, false),
        })),
      },
    })
  },
)

server.registerTool(
  'maps_direction_driving',
  {
    description: '驾车路径规划 API 可以根据用户起终点经纬度坐标规划以小客车、轿车通勤出行的方案，并且返回通勤方案的数据。',
    inputSchema: {
      origin: z.string().describe('出发点经度，纬度，坐标格式为：经度，纬度'),
      destination: z.string().describe('目的地经度，纬度，坐标格式为：经度，纬度'),
    },
  },
  async ({ origin, destination }) => {
    const url = new URL('https://restapi.amap.com/v3/direction/driving')
    url.searchParams.append('origin', origin)
    url.searchParams.append('destination', destination)
    url.searchParams.append('extensions', 'all')
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Direction Driving failed', data)
    return amapText({
      route: {
        origin: data.route?.origin,
        destination: data.route?.destination,
        paths: (data.route?.paths ?? []).map((path) => ({
          path: path.path,
          distance: path.distance,
          duration: path.duration,
          steps: mapSteps(path.steps, false),
        })),
      },
    })
  },
)

server.registerTool(
  'maps_direction_transit_integrated',
  {
    description: '公交路径规划 API 可以根据用户起终点经纬度坐标规划综合各类公共（火车、公交、地铁）交通方式的通勤方案，并且返回通勤方案的数据，跨城场景下必须传起点城市与终点城市',
    inputSchema: {
      origin: z.string().describe('出发点经度，纬度，坐标格式为：经度，纬度'),
      destination: z.string().describe('目的地经度，纬度，坐标格式为：经度，纬度'),
      city: z.string().describe('公共交通规划起点城市'),
      cityd: z.string().describe('公共交通规划终点城市'),
    },
  },
  async ({ origin, destination, city, cityd }) => {
    const url = new URL('https://restapi.amap.com/v3/direction/transit/integrated')
    url.searchParams.append('origin', origin)
    url.searchParams.append('destination', destination)
    url.searchParams.append('city', city ?? '')
    url.searchParams.append('cityd', cityd ?? '')
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Direction Transit Integrated failed', data)
    return amapText({
      route: {
        origin: data.route?.origin,
        destination: data.route?.destination,
        distance: data.route?.distance,
        transits: (data.route?.transits ?? []).map((transit) => ({
          duration: transit.duration,
          walking_distance: transit.walking_distance,
          segments: (transit.segments ?? []).map((segment) => ({
            walking: {
              origin: segment.walking?.origin,
              destination: segment.walking?.destination,
              distance: segment.walking?.distance,
              duration: segment.walking?.duration,
              steps: mapSteps(segment.walking?.steps, true),
            },
            bus: {
              buslines: (segment.bus?.buslines ?? []).map((busline) => ({
                name: busline.name,
                departure_stop: { name: busline.departure_stop?.name },
                arrival_stop: { name: busline.arrival_stop?.name },
                distance: busline.distance,
                duration: busline.duration,
                via_stops: (busline.via_stops ?? []).map((viaStop) => ({ name: viaStop.name })),
              })),
            },
            entrance: { name: segment.entrance?.name },
            exit: { name: segment.exit?.name },
            railway: { name: segment.railway?.name, trip: segment.railway?.trip },
          })),
        })),
      },
    })
  },
)

server.registerTool(
  'maps_distance',
  {
    description: '距离测量 API 可以测量两个经纬度坐标之间的距离,支持驾车、步行以及球面距离测量',
    inputSchema: {
      origins: z.string().describe('起点经度，纬度，可以传多个坐标，使用竖线隔离，比如120,30|120,31，坐标格式为：经度，纬度'),
      destination: z.string().describe('终点经度，纬度，坐标格式为：经度，纬度'),
      type: z.string().optional().describe('距离测量类型,1代表驾车距离测量，0代表直线距离测量，3步行距离测量'),
    },
  },
  async ({ origins, destination, type }) => {
    const url = new URL('https://restapi.amap.com/v3/distance')
    url.searchParams.append('origins', origins)
    url.searchParams.append('destination', destination)
    url.searchParams.append('type', type ?? '1')
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Direction Distance failed', data)
    return amapText({
      results: (data.results ?? []).map((result) => ({
        origin_id: result.origin_id,
        dest_id: result.dest_id,
        distance: result.distance,
        duration: result.duration,
      })),
    })
  },
)

server.registerTool(
  'maps_text_search',
  {
    description: '关键词搜，根据用户传入关键词，搜索出相关的POI',
    inputSchema: {
      keywords: z.string().describe('搜索关键词'),
      city: z.string().optional().describe('查询城市'),
      types: z.string().optional().describe('POI类型，比如加油站'),
    },
  },
  async ({ keywords, city, types }) => {
    const url = new URL('https://restapi.amap.com/v3/place/text')
    url.searchParams.append('keywords', keywords)
    url.searchParams.append('city', city ?? '')
    url.searchParams.append('citylimit', 'false')
    if (types) url.searchParams.append('types', types)
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Text Search failed', data)
    const resciytes = (data.suggestion?.ciytes ?? []).map((c) => ({ name: c.name }))
    return amapText({
      suggestion: { keywords: data.suggestion?.keywords, ciytes: resciytes },
      pois: mapPois(data.pois),
    })
  },
)

server.registerTool(
  'maps_around_search',
  {
    description: '周边搜，根据用户传入关键词以及坐标location，搜索出radius半径范围的POI',
    inputSchema: {
      keywords: z.string().optional().describe('搜索关键词'),
      location: z.string().describe('中心点经度纬度'),
      radius: z.string().optional().describe('搜索半径'),
    },
  },
  async ({ keywords, location, radius }) => {
    const url = new URL('https://restapi.amap.com/v3/place/around')
    url.searchParams.append('location', location)
    url.searchParams.append('radius', radius ?? '1000')
    url.searchParams.append('keywords', keywords ?? '')
    const data = await callAmap(url)
    if (data.status !== '1') return amapError('Around Search failed', data)
    return amapText({ pois: mapPois(data.pois) })
  },
)

await server.connect(new StdioServerTransport())

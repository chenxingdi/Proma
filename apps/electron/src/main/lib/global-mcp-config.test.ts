import { expect, test } from 'bun:test'
import { mergeMcpConfigs } from './agent-workspace-manager'
import type { WorkspaceMcpConfig } from '@proma/shared'

const baseEntry = { type: 'stdio' as const, command: 'bun', args: ['run', 'server.ts'], enabled: true }

test('Given no global MCP When merging Then result equals the workspace config', () => {
  const workspace: WorkspaceMcpConfig = {
    servers: { 'workspace-only': { ...baseEntry } },
  }

  const merged = mergeMcpConfigs({ servers: {} }, workspace)

  expect(Object.keys(merged.servers)).toEqual(['workspace-only'])
  expect(merged.servers['workspace-only']?.isGlobal).toBeUndefined()
})

test('Given global MCPs When merging Then they are marked isGlobal and kept', () => {
  const global: WorkspaceMcpConfig = {
    servers: { 'amap-maps': { ...baseEntry } },
  }

  const merged = mergeMcpConfigs(global, { servers: {} })

  expect(merged.servers['amap-maps']?.isGlobal).toBe(true)
})

test('Given a global MCP carries a workspace test result When merging Then the result is stripped', () => {
  const global: WorkspaceMcpConfig = {
    servers: {
      'osm-mcp-server': {
        ...baseEntry,
        lastTestResult: { success: true, message: 'ok', timestamp: 123 },
      },
    },
  }

  const merged = mergeMcpConfigs(global, { servers: {} })

  expect(merged.servers['osm-mcp-server']?.lastTestResult).toBeUndefined()
  expect(merged.servers['osm-mcp-server']?.isGlobal).toBe(true)
})

test('Given the same name in global and workspace When merging Then the workspace entry wins', () => {
  const global: WorkspaceMcpConfig = {
    servers: { 'amap-maps': { ...baseEntry, command: 'global-cmd' } },
  }
  const workspace: WorkspaceMcpConfig = {
    servers: { 'amap-maps': { ...baseEntry, command: 'workspace-cmd' } },
  }

  const merged = mergeMcpConfigs(global, workspace)

  expect(merged.servers['amap-maps']?.command).toBe('workspace-cmd')
  expect(merged.servers['amap-maps']?.isGlobal).toBeUndefined()
})

import { expect, test } from 'bun:test'
import { normalizeWorkspaceMcpConfig } from './agent-workspace-manager'
import type { WorkspaceMcpConfig } from '@proma/shared'

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/wF4k7QAAAAASUVORK5CYII='

test('Given a custom MCP with a logo When the config is normalized Then the logo survives the round trip', () => {
  const config: WorkspaceMcpConfig = {
    servers: {
      'my-mcp': {
        type: 'stdio',
        command: 'bun',
        args: ['run', 'server.ts'],
        enabled: true,
        logo: PNG_DATA_URL,
      },
    },
  }

  const normalized = normalizeWorkspaceMcpConfig(config)

  expect(normalized.servers['my-mcp']?.logo).toBe(PNG_DATA_URL)
})

test('Given a custom MCP without a logo When the config is normalized Then no logo field is invented', () => {
  const config: WorkspaceMcpConfig = {
    servers: {
      'plain-mcp': { type: 'http', url: 'http://localhost:3000/mcp', enabled: false },
    },
  }

  const normalized = normalizeWorkspaceMcpConfig(config)

  expect(normalized.servers['plain-mcp']?.logo).toBeUndefined()
})

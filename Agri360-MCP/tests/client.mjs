import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
const endpoint = new URL(process.env.AGRI_MCP_URL || 'http://127.0.0.1:3000/api/mcp')
const token = process.env.AGRI_MCP_TOKEN
if (!token) throw new Error('Issue a token in MCP vault. Set AGRI_MCP_TOKEN for this process.')
if (endpoint.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))
  throw Error('Use HTTPS outside localhost.')
const client = new Client({ name: 'agri360-demo', version: '1.0' })
try {
  await client.connect(
    new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
    }),
  )
  console.log(
    'Available tools:',
    (await client.listTools()).tools.map((t) => t.name),
  )
  const { resources } = await client.listResources()
  console.log(
    'Readable resources:',
    resources.map((r) => r.uri),
  )
  const parcel_id = process.env.AGRI_PARCEL || 'lam-east'
  const result = await client.callTool({ name: 'get_soil_suitability', arguments: { parcel_id } })
  if (result.isError) throw Error(result.content[0].text)
  console.log(
    'Soil score',
    result.structuredContent.average,
    'Best cell',
    result.structuredContent.best_zone,
  )
  if (process.argv.includes('--draft')) {
    const args = {
      parcel_id,
      crop: 'Chilli',
      irrigation_type: 'drip',
      spray_schedule: 'Hold for field inspection',
    }
    const response = await client.callTool({ name: 'propose_farm_plan', arguments: args })
    if (response.isError) throw Error(response.content[0].text)
    console.log('Draft:', response.structuredContent.plan.status, 'See Audit & arena.')
  }
} finally {
  await client.close()
}

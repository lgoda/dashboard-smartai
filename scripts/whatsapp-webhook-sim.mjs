/**
 * Simulatore di eventi WhatsApp firmati per la rotta /api/whatsapp-business/webhook.
 * Legge META_APP_SECRET e META_WEBHOOK_VERIFY_TOKEN dall'ambiente e non li stampa mai.
 *
 * Uso:
 *   node --env-file=.env.local scripts/whatsapp-webhook-sim.mjs <scenario> [--url http://localhost:3000]
 *        [--phone-id <id>] [--waba <id>] [--from 39333...] [--text "..."] [--wamid <id>] [--status delivered]
 *        [--ref <uuid>] [--code 131050] [--media-id <id>]
 *
 * Scenari: verify, verify-bad, bad-signature, text, stop, image, status, echo, edit, revoke, only-user-id,
 *          unknown, history, history-refused, broken-batch
 */

import { createHmac, randomUUID } from 'node:crypto'

const [scenario, ...rest] = process.argv.slice(2)
const args = {}
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, '')] = rest[i + 1]

const url = `${args.url ?? 'http://localhost:3000'}/api/whatsapp-business/webhook`
const phoneId = args['phone-id'] ?? 'SIM_PHONE'
const waba = args.waba ?? 'SIM_WABA'
const from = args.from ?? '393330000001'
const now = Math.floor(Date.now() / 1000)
const wamid = args.wamid ?? `wamid.SIM.${randomUUID()}`

const envelope = (field, value) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: waba, time: now, changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '15550000000', phone_number_id: phoneId }, ...value } }] }],
})

const inbound = (message, contact = { wa_id: from, user_id: `IT.SIM${from}`, profile: { name: 'Contatto di prova' } }) =>
  envelope('messages', { contacts: [contact], messages: [{ from, from_user_id: contact.user_id, id: wamid, timestamp: String(now), ...message }] })

const scenarios = {
  text: () => inbound({ type: 'text', text: { body: args.text ?? 'Messaggio di prova dal simulatore' } }),
  stop: () => inbound({ type: 'text', text: { body: 'STOP' } }),
  image: () => inbound({ type: 'image', image: { id: args['media-id'] ?? 'SIM_MEDIA', mime_type: 'image/jpeg', sha256: 'x', caption: 'foto' } }),
  'only-user-id': () =>
    envelope('messages', {
      contacts: [{ user_id: 'IT.SIMONLYUSER', profile: { name: 'Solo identificativo' } }],
      messages: [{ from_user_id: 'IT.SIMONLYUSER', id: wamid, timestamp: String(now), type: 'text', text: { body: 'ciao senza numero' } }],
    }),
  status: () =>
    envelope('messages', {
      statuses: [{
        id: wamid,
        status: args.status ?? 'delivered',
        timestamp: String(now),
        recipient_id: from,
        recipient_user_id: `IT.SIM${from}`,
        ...(args.ref ? { biz_opaque_callback_data: args.ref } : {}),
        ...(args.code ? { errors: [{ code: Number(args.code), title: 'simulato' }] } : {}),
      }],
    }),
  echo: () => envelope('smb_message_echoes', { message_echoes: [{ from: '15550000000', to: from, to_user_id: `IT.SIM${from}`, id: wamid, timestamp: String(now), type: 'text', text: { body: args.text ?? 'Risposta dal telefono' } }] }),
  edit: () => inbound({ type: 'edit', edit: { original_message_id: args.wamid, message: { type: 'text', text: { body: args.text ?? 'testo modificato' } } } }),
  revoke: () => inbound({ type: 'revoke', revoke: { original_message_id: args.wamid } }),
  unknown: () => {
    const body = inbound({ type: 'text', text: { body: 'numero sconosciuto' } })
    body.entry[0].changes[0].value.metadata.phone_number_id = 'NOT_CONNECTED'
    body.entry[0].id = 'NOT_CONNECTED_WABA'
    return body
  },
  history: () =>
    envelope('history', {
      history: [{
        metadata: { phase: 0, chunk_order: 1, progress: 100 },
        threads: [{ id: from, context: { wa_id: from }, messages: [
          { from, id: `${wamid}.h1`, timestamp: String(now - 86400), type: 'text', text: { body: 'messaggio vecchio del contatto' }, history_context: { status: 'read' } },
          { from: '15550000000', id: `${wamid}.h2`, timestamp: String(now - 86000), type: 'text', text: { body: 'STOP' }, history_context: { status: 'read' } },
        ] }],
      }],
    }),
  'history-refused': () => envelope('history', { history: [{ errors: [{ code: 2593109, title: 'History sync is turned off' }] }] }),
  'broken-batch': () =>
    envelope('messages', {
      contacts: [{ wa_id: from, user_id: `IT.SIM${from}` }],
      messages: [
        { from, id: `${wamid}.ok`, timestamp: String(now), type: 'text', text: { body: 'elemento valido' } },
        { from, id: `${wamid}.broken`, timestamp: '99999999999999', type: 'text', text: { body: 'elemento con orario impossibile' } },
      ],
    }),
}

async function main() {
  const secret = process.env.META_APP_SECRET
  const verifyToken = process.env.META_WEBHOOK_VERIFY_TOKEN
  if (scenario === 'verify' || scenario === 'verify-bad') {
    const token = scenario === 'verify' ? verifyToken : 'token-sbagliato'
    const response = await fetch(`${url}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token ?? '')}&hub.challenge=sfida123`)
    console.log(response.status, await response.text())
    return
  }
  const build = scenario === 'bad-signature' ? scenarios.text : scenarios[scenario]
  if (!build) throw new Error(`Scenario sconosciuto: ${scenario}`)
  if (!secret) throw new Error('META_APP_SECRET mancante nell\'ambiente')
  const body = JSON.stringify(build())
  const signature = scenario === 'bad-signature' ? 'sha256=' + '0'.repeat(64) : 'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature }, body })
  console.log(response.status, await response.text(), `wamid=${wamid}`)
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})

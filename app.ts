import initWhatsAppBot from './utils/whatsapp.js'

// Start the WhatsApp bot
const client = initWhatsAppBot()
console.log("Here")
// Export for tests or further integration
export default client

const WS_URL = (import.meta.env.VITE_BASE_URL || 'http://localhost:8000').replace(/^http/, 'ws')

const PING_EVERY = 15000
const DEAD_AFTER = 45000

export default class Signaling{
    constructor(code){
        this.code = code
        this.ws = null
        this.handlers = {}
        this.closedByUs = false
        this.pingTimer = null
        this.lastSeen = 0
    }

    on(type, handler){
        this.handlers[type] = handler
        return this
    }

    connect({token, name, guestId}){
        return new Promise((resolve, reject) =>{
            const ws = new WebSocket(`${WS_URL}/ws/room/${this.code}`)
            this.ws = ws

            ws.onopen = () => {
                this.send({type: 'join', token, name, guest_id: guestId})
                this.startHeartbeat()
            }

            ws.onmessage = (e) => {
                this.lastSeen = Date.now()
                const message = JSON.parse(e.data)
                if(message.type === 'pong') return
                if(message.type === 'joined') resolve(message)
                this.handlers[message.type]?.(message)
            }

            ws.onclose = (e) =>{
                this.stopHeartbeat()
                reject(e)
                if(!this.closedByUs) this.handlers.close?.(e)
            }
        })
    }

    startHeartbeat(){
        this.lastSeen = Date.now()
        this.pingTimer = setInterval(() => {
            if(Date.now() - this.lastSeen > DEAD_AFTER){
                this.drop()
                return
            }
            this.send({type: 'ping'})
        }, PING_EVERY)
    }

    stopHeartbeat(){
        clearInterval(this.pingTimer)
        this.pingTimer = null
    }

    // the socket looks open but nothing comes back: treat it as lost
    drop(){
        const ws = this.ws
        this.stopHeartbeat()
        if(!ws) return
        ws.onmessage = null
        ws.onclose = null
        try { ws.close() } catch { /* already closed */ }
        if(!this.closedByUs) this.handlers.close?.({code: 1006})
    }

    send(msg){
        if(this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
    }

    close(){
        this.closedByUs = true
        this.stopHeartbeat()
        this.ws?.close()
    }
}
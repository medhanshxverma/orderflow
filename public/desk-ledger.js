// Integer ten-thousandths of USD for cash and fills. Average-cost P&L is display-only.
const initialCash = 100_000_000;
const sideName = side => side === 0 ? "Buy" : "Sell";

export class DeskLedger {
    constructor(matcher, seeds) {
        this.matcher = matcher;
        this.matcher.reset();
        this.sequence = 0;
        this.book = [];
        this.fills = [];
        this.orders = new Map();
        this.cash = initialCash;
        this.shares = 0;
        this.basis = 0;
        this.realized = 0;
        this.halted = false;
        this.previewed = null;
        for (const command of seeds) {
            const result = this.matcher.submit(command);
            if (result.result !== "ok") throw Error("Fixture failed to initialize.");
            this.book = result.book;
            this.sequence = Math.max(this.sequence, Number(command[0]));
        }
    }

    state() {
        const buys = this.book.filter(o => this.orders.get(o.id)?.side === 0);
        const sells = this.book.filter(o => this.orders.get(o.id)?.side === 1);
        const reservedCash = buys.reduce((sum, o) => sum + o.price * o.remaining, 0);
        const reservedShares = sells.reduce((sum, o) => sum + o.remaining, 0);
        const bids = this.book.filter(o => !o.side).map(o => o.price);
        const asks = this.book.filter(o => o.side).map(o => o.price);
        const bid = bids.length ? Math.max(...bids) : null;
        const ask = asks.length ? Math.min(...asks) : null;
        const mark = bid !== null && ask !== null ? (bid + ask) / 2 : null;
        return {cash:this.cash, buyingPower:this.cash-reservedCash, shares:this.shares,
            availableShares:this.shares-reservedShares, bid, ask, mark, equity:mark === null && this.shares ? null : this.cash + this.shares*(mark || 0),
            realized:this.realized, unrealized:mark===null && this.shares ? null : this.shares*(mark || 0)-this.basis,
            orders:[...this.orders.values()].reverse(), fills:[...this.fills].reverse(),
            sequence:this.sequence, halted:this.halted, review:this.previewed};
    }

    review(side, qty, price, market=false) {
        if (this.halted) throw Error("New simulated orders are paused.");
        if (![0,1].includes(side) || !Number.isInteger(qty) || qty<1 || qty>100)
            throw Error("Use 1–100 whole shares.");
        if (typeof market !== "boolean" || (!market && (!Number.isInteger(price) || price%100 || price<100 || price>100_000_000)))
            throw Error("Use a positive limit on the $0.01 tick, up to $10,000.");
        const eligible=this.book.filter(o=>o.side!==side && (market || (side===0 ? o.price<=price : o.price>=price)))
            .sort((a,b)=>(side===0 ? a.price-b.price : b.price-a.price) || a.priority-b.priority);
        let next=qty, cost=0;
        for (const resting of eligible) {
            if (!next) break;
            if (this.orders.has(resting.id)) throw Error("This ticket would cross your own resting order.");
            const fill=Math.min(next,resting.remaining);
            cost+=fill*resting.price; next-=fill;
        }
        const estimate = side===0 ? (market ? cost : qty*price) : 0;
        const state=this.state();
        if (side===0 && estimate>state.buyingPower) throw Error("Insufficient unreserved simulated cash.");
        if (side===1 && qty>state.availableShares) throw Error("Insufficient unreserved shares.");
        this.previewed = {rev:this.sequence,side,qty,price:market ? 0 : price, market,estimate,immediate:qty-next,expires:Date.now()+45_000};
        return this.state();
    }

    apply(op,side,price,qty,owned=false,target=null) {
        if (this.sequence>=4000) throw Error("Session limit reached. Reset the desk.");
        const cmd=++this.sequence;
        const id=target || String(10_000+cmd);
        this.previewed=null;
        const result=this.matcher.submit([cmd,op,id,side,price,qty,0,0]);
        if (result.result!=="ok") throw Error(result.result);
        if (owned) this.orders.set(id,{id,side,qty,price,remaining:qty,status:"Working",market:op===1});
        for(const event of result.events) {
            if(event.kind==="trade") {
                const mine=this.orders.get(event.id) || this.orders.get(event.other);
                if(!mine) continue;
                const gross=event.qty*event.price;
                if(mine.side===0) {
                    this.cash-=gross; this.shares+=event.qty; this.basis+=gross;
                } else {
                    const released=this.basis*(event.qty/this.shares);
                    this.realized+=gross-released; this.basis-=released;
                    this.shares-=event.qty; this.cash+=gross;
                }
                mine.remaining-=event.qty;
                mine.status=mine.remaining ? "Partially filled" : "Filled";
                this.fills.push({event:event.seq,id:mine.id,side:sideName(mine.side),qty:event.qty,price:event.price,
                    other:mine.id===event.id ? event.other : event.id});
            } else if (["cancelled","expired"].includes(event.kind)) {
                const mine=this.orders.get(event.id);
                if(mine) mine.status=event.kind==="cancelled" ? "Cancelled" : "Expired";
            }
        }
        this.book=result.book;
        if (this.cash < 0 || this.shares < 0) throw Error("Ledger reconciliation failed.");
        return this.state();
    }

    confirm() {
        const r=this.previewed;
        if (!r || r.rev!==this.sequence || Date.now()>r.expires || this.halted) throw Error("Preview the current ticket again.");
        return this.apply(r.market ? 1 : 0,r.side,r.price,r.qty,true);
    }

    cancel(id) {
        const mine=this.orders.get(id);
        if (!mine || !this.book.some(o=>o.id===id)) throw Error("Order is no longer working.");
        return this.apply(2,mine.side,0,0,false,id);
    }

    step(side) {
        if (![0,1].includes(side)) throw Error("Invalid synthetic flow.");
        return this.apply(1,side,0,20);
    }
}

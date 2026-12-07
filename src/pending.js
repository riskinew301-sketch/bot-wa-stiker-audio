export class PendingAudio {
  #items = new Map();
  constructor({ttl=120_000, now=Date.now}={}) { this.ttl=ttl; this.now=now; }
  set(key, visual) {
    for (const [id,entry] of this.#items) if (entry.expires <= this.now()) this.#items.delete(id);
    if (this.#items.size >= 100) this.#items.delete(this.#items.keys().next().value);
    this.#items.set(key,{visual,expires:this.now()+this.ttl});
  }
  take(key) {
    const entry=this.#items.get(key);
    this.#items.delete(key);
    return entry && entry.expires > this.now() ? entry.visual : null;
  }
  cancel(key) { this.#items.delete(key); }
}

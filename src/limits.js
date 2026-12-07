export async function collectLimited(stream, maxBytes = 16 * 1024 * 1024) {
  const chunks=[];
  let size=0;
  for await (const chunk of stream) {
    size+=chunk.length;
    if(size>maxBytes) throw new Error('Media terlalu besar. Batas input 16 MiB.');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

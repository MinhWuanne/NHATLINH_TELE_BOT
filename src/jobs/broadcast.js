// Shared across schedules. Count individual Telegram messages, including album items.
export function createBudget(now=Date.now, wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const starts=[];
  let blockedUntil=0;
  return {
    pause(seconds){blockedUntil=Math.max(blockedUntil,now()+1000*seconds)},
    blocked(){return now()<blockedUntil},
    async reserve(cost,stop){
      while(!stop() && now()>=blockedUntil){
        const time=now();
        while(starts.length && starts[0]<=time-1000)starts.shift();
        if(starts.length+cost<=25){
          for(let i=0;i<cost;i++)starts.push(time);
          return true;
        }
        await wait(starts[0]+1000-time);
      }
      return false;
    }
  };
}

export async function broadcast(rows,deliver,stop){
  let next=0, failure;
  async function worker(){
    while(!failure && !stop() && next<rows.length){
      try{await deliver(rows[next++])}
      catch(error){failure=error}
    }
  }
  await Promise.all(Array.from({length:Math.min(10,rows.length)},worker));
  if(failure)throw failure;
}

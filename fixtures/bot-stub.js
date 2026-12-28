process.on('message',m=>{if(m==='stop')process.exit(0)});
process.send('ready');

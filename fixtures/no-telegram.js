// Loaded only by the isolated HTTP integration test child.
globalThis.fetch=async()=>{throw Error('External network disabled in tests')};

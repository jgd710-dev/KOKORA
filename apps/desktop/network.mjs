// Optional isolated desktop test ports; normal browser and desktop defaults stay intact.
const offset=process.env.KOKORA_DESKTOP_OWNER?Number(process.env.KOKORA_DESKTOP_PORT_OFFSET||0):0;
if(!Number.isInteger(offset)||offset<0||offset>20000)throw Error('DESKTOP_INVALID_PORT_OFFSET');
export const uiPort=19300+offset,apiPort=19351+offset;
export const uiOrigin='http://127.0.0.1:'+uiPort,apiOrigin='http://127.0.0.1:'+apiPort;
export const projectPortOffset=offset;

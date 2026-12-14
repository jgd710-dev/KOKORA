export function projectPorts(index) {
  const offset=process.env.KOKORA_DESKTOP_OWNER?Number(process.env.KOKORA_DESKTOP_PORT_OFFSET||0):0;
  if (!Number.isInteger(index) || index < 0 || 19502 + Math.max(0,index - 10) * 2 > 65535) throw Error('Invalid project port slot');
  return index < 10
    ? {agentPort: 19401 + index + offset, executorPort: 19411 + index + offset}
    : {agentPort: 19501 + (index - 10) * 2 + offset, executorPort: 19502 + (index - 10) * 2 + offset};
}

import { defaultDeviceSize, type Device } from './deck'

export const deviceSymbols = {
  灯具: {
    color: '9C5300', outline: 'ellipse',
    lines: [[-.035, .045, .035, .045], [-.026, .075, .026, .075],
      [0, -.091, 0, -.116], [-.071, -.061, -.091, -.081], [.071, -.061, .091, -.081]],
    bulb: true,
  },
  插座: {
    color: '145898', outline: 'rect',
    lines: [[-.041, -.047, -.041, .015], [.041, -.047, .041, .015], [0, .044, 0, .067]],
    bulb: false,
  },
} as const

export const symbolRadius = .135
export const bulbCenterY = -.023
export const bulbRadius = .056

export function DeviceSymbol({ type, w = defaultDeviceSize.w, h = defaultDeviceSize.h, selected }: { type: Device['type']; w?: number; h?: number; selected?: boolean }) {
  const symbol = deviceSymbols[type]
  const color = '#' + symbol.color
  const outline = selected ? '#bf1c13' : color
  return <g transform={`scale(${w / defaultDeviceSize.w} ${h / defaultDeviceSize.h})`}>
    {symbol.outline === 'ellipse' ?
      <circle r={symbolRadius} fill="white" stroke={outline} strokeWidth=".014"/> :
      <rect x={-symbolRadius} y={-symbolRadius} width={2 * symbolRadius} height={2 * symbolRadius}
        fill="white" stroke={outline} strokeWidth=".014"/>}
    {symbol.bulb && <circle cy={bulbCenterY} r={bulbRadius} fill="none" stroke={color} strokeWidth=".013"/>}
    {symbol.lines.map(([x1, y1, x2, y2], index) => <line key={index}
      x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth=".013" strokeLinecap="round"/>)}
  </g>
}

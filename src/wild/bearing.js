// North on the paper map is -Z. Positive Three.js yaw turns west.
// The simulation already folds the driver's smoothed look angle into yaw.
export function compassBearing({yaw}){
  return ((-yaw*(180/Math.PI))%360+360)%360
}

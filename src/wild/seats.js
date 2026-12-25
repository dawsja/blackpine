// Where people sit and stand, in the frame of the model they are in. Models
// face -Z with the driver on the left. The first-person camera, the player's
// own body and the figures of other players all read this one table.
//   eye    first-person camera
//   hip    pivot of the pelvis when seated
//   floor  height of the floor under the boots
//   feet   how far in front of the hips the heels rest
//   yaw    way the seat faces, relative to the vehicle
//   out    first place to try when getting out, to the side and forward
//   hands  what the left and the right hand hold on to, or null
export const seats={
  jeep:[
    {eye:[-.39,1.515,.505],hip:[-.39,.885,.53],floor:.64,feet:.66,yaw:0,out:[-1.59,.27],hands:null},
    {eye:[.39,1.545,.49],hip:[.39,.885,.53],floor:.64,feet:.62,yaw:0,out:[1.59,.27],hands:[null,[.765,1.112,.61]]},
    {eye:[-.35,1.72,1.3],hip:[-.36,1.01,1.345],floor:.65,feet:.4,yaw:0,out:[-1.6,1.25],hands:[[-.51,1.295,.891],[-.27,1.295,.891]]},
    {eye:[.35,1.72,1.3],hip:[.36,1.01,1.345],floor:.65,feet:.4,yaw:0,out:[1.6,1.25],hands:[[.27,1.295,.891],[.51,1.295,.891]]}
  ],
  pickup:[
    {eye:[-.39,1.515,.505],hip:[-.39,.955,.53],floor:.68,feet:.66,yaw:0,out:[-1.59,.27],hands:null},
    {eye:[.39,1.57,.49],hip:[.39,.95,.53],floor:.68,feet:.62,yaw:0,out:[1.59,.27],hands:[null,[.69,1.015,.22]]},
    {eye:[-.36,2.04,1.47],hip:[-.36,1.335,1.515],floor:.755,feet:.42,yaw:0,out:[-1.62,1.4],hands:[[-.49,1.574,1.024],[-.23,1.574,1.024]]},
    {eye:[.36,2.04,1.47],hip:[.36,1.335,1.515],floor:.755,feet:.42,yaw:0,out:[1.62,1.4],hands:[[.23,1.574,1.024],[.49,1.574,1.024]]}
  ],
  wagon:[
    {eye:[-.39,1.515,.505],hip:[-.39,.955,.53],floor:.68,feet:.66,yaw:0,out:[-1.59,.27],hands:null},
    {eye:[.39,1.57,.49],hip:[.39,.95,.53],floor:.68,feet:.62,yaw:0,out:[1.59,.27],hands:[null,[.69,1.015,.22]]},
    {eye:[-.32,1.6,1.32],hip:[-.335,.965,1.365],floor:.685,feet:.46,yaw:0,out:[-1.6,1.2],hands:[[-.69,1.03,1.03],null]},
    {eye:[.32,1.6,1.32],hip:[.335,.965,1.365],floor:.685,feet:.46,yaw:0,out:[1.6,1.2],hands:[null,[.69,1.03,1.03]]}
  ]
}
export const seatNames=['driver','front passenger','rear left','rear right']
// Standing places at the open door of the helicopter: the eye relative to the
// first jumper, who stands in the middle. Everyone has a clear way out.
export const jumpPlaces=[[0,0,0],[-.66,0,-.2],[-.36,0,.66],[.4,0,.66]]
// Where a free hand holds on: a grab handle overhead, the door rail for the second.
export const jumpHolds=[[.17,.14,-.17],[-.764,-.2,-.658],[-.7605,.14,.5],[.7605,.14,.5]]

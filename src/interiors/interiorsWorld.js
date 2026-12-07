// The city registers the shops you can walk into once (City.jsx); the maps read them.
let rooms = []
export const setInteriorRooms = (list) => { rooms = list }
export const interiorRooms = () => rooms

/** How each kind of shop is marked on the maps: a colour, an icon and a name for the legend. */
export const ROOM_MARK = {
  pizzeria: { colour: '#e8452c', icon: '🍕', name: 'Pizzaria' },
  boteco: { colour: '#f2a21a', icon: '🍺', name: 'Boteco' },
  padaria: { colour: '#b48cff', icon: '🥐', name: 'Padaria' },
  farmacia: { colour: '#2fbf71', icon: '💊', name: 'Farmácia' },
}

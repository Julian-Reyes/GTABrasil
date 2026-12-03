// The city registers the planned spots once; simulation and markers only read them.
let world = null
export const setDeliveryWorld = (w) => { world = w }
export const deliveryWorld = () => world

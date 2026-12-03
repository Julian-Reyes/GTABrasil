import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import TreeLab from './world/trees/TreeLab.jsx'
import CarLab from './world/cars/CarLab.jsx'
import './styles.css'

// ?treelab and ?carlab open the test scenes instead of the game
const params = new URLSearchParams(location.search)
const Root = params.has('treelab') ? TreeLab : params.has('carlab') ? CarLab : App
createRoot(document.getElementById('root')).render(<Root />)

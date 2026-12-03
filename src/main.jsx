import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import TreeLab from './world/trees/TreeLab.jsx'
import './styles.css'

// ?treelab opens the tree test scene instead of the game
const lab = new URLSearchParams(location.search).has('treelab')
createRoot(document.getElementById('root')).render(lab ? <TreeLab /> : <App />)

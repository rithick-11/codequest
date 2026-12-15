import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './index.css';
import Leaderboard from './Leaderboard';
import Admin from './Admin';
import Rules from './Rules';


const App = () => (
    <Routes>
      <Route path="/" element={<Leaderboard />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/rules" element={<Rules />} />
    </Routes>
);


export default App;

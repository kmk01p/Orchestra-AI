# 리액트 쇼핑몰

리액트 모양 견본입니다.

```file:package.json
{ "name": "shop", "dependencies": { "react": "^18.2.0", "react-router-dom": "^6.0.0", "tailwindcss": "^3.4.0" } }
```

```file:index.html
<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>리액트 옷가게</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>
```

```file:src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>
);
```

```file:src/index.css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

```file:src/data/items.json
[{ "id": 1, "name": "린넨 셔츠", "price": 39000 }, { "id": 2, "name": "와이드 팬츠", "price": 52000 }]
```

```file:src/store.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
export interface Item { id: number; name: string; price: number }
interface Cart { items: Item[]; add: (i: Item) => void }
export const useCart = create<Cart>()(persist((set) => ({ items: [], add: (i) => set((s) => ({ items: [...s.items, i] })) }), { name: 'cart' }));
```

```file:src/App.tsx
import { Routes, Route, Link, NavLink } from 'react-router-dom';
import { ShoppingBag, Facebook } from 'lucide-react';
import { motion } from 'framer-motion';
import { BarChart, Bar, XAxis } from 'recharts';
import { Swiper } from 'swiper/react';
import Home from '@/pages/Home';
import CartPage from './pages/CartPage';
import styles from './App.module.css';
import logo from './assets/logo.png';
import { useCart, type Item } from './store';

export default function App() {
  const items = useCart((s) => s.items);
  return (
    <div id="app" className="min-h-screen bg-slate-900 text-white">
      <header className={`flex items-center gap-4 p-4 ${styles.bar}`}>
        <img src={logo} alt="logo" className="w-10 h-10" />
        <Link to="/" id="home">옷가게</Link>
        <NavLink to="/cart" id="cart"><ShoppingBag className="inline" /> 장바구니 <b id="n">{items.length}</b></NavLink>
        <Facebook />
      </header>
      <motion.div animate={{ opacity: 1 }}><Swiper><span>슬라이드</span></Swiper></motion.div>
      <Routes><Route path="/" element={<Home />} /><Route path="/cart" element={<CartPage />} /><Route path="/item/:id" element={<p>상품</p>} /></Routes>
      <BarChart width={200} height={80} data={[{ d: '월', v: 3 }]}><XAxis dataKey="d" /><Bar dataKey="v" /></BarChart>
    </div>
  );
}
```

```file:src/App.module.css
.bar { border-bottom: 3px solid rgb(9, 8, 7); }
```

```file:src/pages/Home.tsx
import items from '../data/items.json';
import { useCart } from '../store';
import { Button } from '@/components/ui/button';
export default function Home() {
  const add = useCart((s) => s.add);
  return <main className="grid grid-cols-2 gap-4 p-4">{items.map((x) => <div key={x.id} className="rounded-xl bg-white p-4 text-slate-900"><h3>{x.name}</h3><Button className="add" onClick={() => add(x)}>담기</Button></div>)}</main>;
}
```

```file:src/pages/CartPage.tsx
import { useCart } from '../store';
import { useNavigate } from 'react-router-dom';
export default function CartPage() {
  const nav = useNavigate(); const items = useCart((s) => s.items);
  return <main className="p-4"><h1>장바구니</h1><p id="sum">{items.reduce((n, x) => n + x.price, 0).toLocaleString()}원</p><button id="go" onClick={() => nav('/')}>계속 쇼핑</button><a id="hard" href="/">첫 화면</a></main>;
}
```

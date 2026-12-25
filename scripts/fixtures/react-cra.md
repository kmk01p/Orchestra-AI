# 예전 방식 리액트

예전 방식 견본입니다.

```js
// src/index.js
import React from 'react';
import ReactDOM from 'react-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import App from './App';
import './App.css';
export const cart = createSlice({ name: 'cart', initialState: { n: 0 }, reducers: { add: (s) => { s.n += 1; } } });
const store = configureStore({ reducer: { cart: cart.reducer } });
const router = createBrowserRouter([{ path: '/', element: <App /> }, { path: '/done', element: <h1 id="done">끝</h1> }]);
ReactDOM.render(<Provider store={store}><RouterProvider router={router} /></Provider>, document.getElementById('root'));
```

```js
// src/App.js
import { useSelector, useDispatch } from 'react-redux';
import styled from 'styled-components';
import { Link } from 'react-router-dom';
import Broken from './Broken';
const Box = styled.div`background: rgb(11, 12, 13);`;
export default function App() {
  const n = useSelector((s) => s.cart.n); const send = useDispatch();
  return <Box id="box"><p className="t">담은 수 <i id="rn">{n}</i></p><button id="radd" onClick={() => send({ type: 'cart/add' })}>담기</button><Broken /><Link id="fin" to="/done">끝내기</Link></Box>;
}
```

```css
/* src/App.css */
.t { color: rgb(1, 200, 3); }
```

```jsx
// src/Broken.jsx
export default function Broken() {
  return <div><p>여기서 글이 끊
```

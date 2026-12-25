# 리액트 한 장

리액트 한 장 견본입니다.

```jsx
import React, { useState } from 'react';

const Card = ({ name, onAdd }) => <div className="card"><b>{name}</b><button className="buy" onClick={onAdd}>담기</button></div>;

function App() {
  const [n, setN] = useState(0);
  return <div style={{ background: 'rgb(3, 2, 1)', color: 'white' }} id="one"><h1>담은 수 <span id="cnt">{n}</span></h1><Card name="모자" onAdd={() => setN(n + 1)} /></div>;
}
```

```html old.html
<!DOCTYPE html><html><head><title>CDN 리액트</title>
<script src="https://unpkg.com/react@18/umd/react.development.js" crossorigin></script><script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script><script src="https://unpkg.com/@babel/standalone/babel.min.js"></script></head>
<body><div id="root"></div><script type="text/babel">
const { useState } = React;
function App() { const [n, setN] = useState(0); return <button id="cdn" onClick={() => setN(n + 1)}>눌림 {n}</button>; }
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
</script></body></html>
```

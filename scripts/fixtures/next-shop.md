# 넥스트 쇼핑몰

넥스트 모양 견본입니다.

```tsx
// app/layout.tsx
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import Link from 'next/link';
import './globals.css';
const inter = Inter({ subsets: ['latin'] });
export const metadata: Metadata = { title: 'Next' };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="ko"><body className={`${inter.className} bg-stone-100`} id="shell"><nav><Link href="/" id="home">홈</Link> <Link href="/products/2" id="p2">2번</Link></nav>{children}</body></html>);
}
```

```tsx
// app/page.tsx
import Image from 'next/image';
import Link from 'next/link';
async function getItems() { return [{ id: 1, name: '셔츠' }, { id: 2, name: '바지' }]; }
export default async function Page() {
  const items = await getItems();
  return <main><h1>오늘의 옷</h1><Image src="/hero.jpg" alt="hero" width={200} height={100} />{items.map((x) => <Link key={x.id} className="item" href={`/products/${x.id}`}>{x.name}</Link>)}</main>;
}
```

```tsx
// app/products/[id]/page.tsx
'use client';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
export default function Product() {
  const { id } = useParams<{ id: string }>(); const router = useRouter(); const [n, setN] = useState(0);
  return <main><h1 id="pid">상품 {id}</h1><button id="plus" onClick={() => setN(n + 1)}>수량 {n}</button><button id="back" onClick={() => router.push('/')}>돌아가기</button></main>;
}
```

```css
/* app/globals.css */
@import "tailwindcss";
```

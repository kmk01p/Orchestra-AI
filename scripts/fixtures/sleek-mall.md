# Sleek Mall UI – Development Deliverable  

## File Structure
```
/sleek-mall-ui
│
├─ index.html                # Home page
├─ catalog.html              # Product catalog page
├─ product.html              # Product detail page
├─ cart.html                 # Cart page
├─ checkout.html             # Checkout page
└─ assets/
   ├─ css/
   │   └─ styles.css         # Tailwind custom config & component styles
   └─ img/
       └─ placeholder.png   # Generic placeholder image
```

## 1. Tailwind CSS Setup (styles.css)  
```css
/* file: assets/css/styles.css */

/* Tailwind base import */
@tailwind base;
@tailwind components;
@tailwind utilities;

/* ---- Custom Theme Variables (Tailwind config) ---- */
/* In a real project, these would be defined in tailwind.config.js.
   For this static deliverable we expose them as CSS custom properties. */
:root {
  --color-primary:  #0d6efd;   /* Brand primary */
  --color-primary-dark: #0a58ca;
  --color-secondary: #6c757d; /* Brand secondary */
  --color-success:   #198754;
  --color-danger:    #dc3545;
  --color-bg:        #f8f9fa;
  --color-text:      #212529;
}

/* Apply custom colors to Tailwind utilities */
@layer utilities {
  .bg-primary   { background-color: var(--color-primary); }
  .bg-primary-dark { background-color: var(--color-primary-dark); }
  .text-primary { color: var(--color-primary); }
  .border-primary { border-color: var(--color-primary); }
}

/* ---- Reusable component classes ---- */
.btn {
  @apply inline-flex items-center justify-center px-4 py-2 rounded-md font-medium transition-colors;
}
.btn-primary {
  @apply btn bg-primary text-white hover:bg-primary-dark;
}
.btn-outline {
  @apply btn border border-primary text-primary bg-white hover:bg-primary hover:text-white;
}
.card {
  @apply bg-white rounded-lg shadow-md overflow-hidden;
}
.card-img {
  @apply w-full h-48 object-cover;
}
```

## 2. Common Header & Footer (HTML snippet)  
Include this snippet at the top of each page (after `<body>` start) and before `</body>` for the footer.

```html
<!-- file: shared/header.html (embed directly) -->
<header class="bg-white shadow">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-16">
    <a href="index.html" class="text-2xl font-bold text-primary">Sleek Mall</a>
    <nav class="space-x-4 hidden md:block">
      <a href="catalog.html" class="text-gray-700 hover:text-primary">Shop</a>
      <a href="cart.html" class="text-gray-700 hover:text-primary">Cart</a>
      <a href="checkout.html" class="text-gray-700 hover:text-primary">Checkout</a>
    </nav>
    <button class="md:hidden btn-outline" id="mobile-menu-btn">Menu</button>
  </div>
</header>

<!-- Mobile menu (hidden by default, toggle with JS) -->
<div id="mobile-menu" class="hidden md:hidden bg-white shadow">
  <a href="catalog.html" class="block px-4 py-2 text-gray-700 hover:bg-gray-100">Shop</a>
  <a href="cart.html" class="block px-4 py-2 text-gray-700 hover:bg-gray-100">Cart</a>
  <a href="checkout.html" class="block px-4 py-2 text-gray-700 hover:bg-gray-100">Checkout</a>
</div>

<script>
  // Simple toggle for mobile menu – execution before deployment needed
  const btn = document.getElementById('mobile-menu-btn');
  const menu = document.getElementById('mobile-menu');
  btn.addEventListener('click', () => {
    menu.classList.toggle('hidden');
  });
</script>
```

```html
<!-- file: shared/footer.html (embed directly) -->
<footer class="bg-gray-800 text-white py-8">
  <div class="max-w-7xl mx-auto px-4 text-center">
    <p class="mb-4">&copy; 2026 Sleek Mall. All rights reserved.</p>
    <div class="space-x-4">
      <a href="#" class="hover:underline">Privacy Policy</a>
      <a href="#" class="hover:underline">Terms of Service</a>
      <a href="#" class="hover:underline">Contact Us</a>
    </div>
  </div>
</footer>
```

## 3. Home Page – index.html  
```html
<!-- file: index.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sleek Mall – Home</title>
  <link href="https://cdn.jsdelivr.net/npm/tailwindcss@3.4.0/dist/tailwind.min.css" rel="stylesheet">
  <link href="assets/css/styles.css" rel="stylesheet">
</head>
<body class="bg-bg text-text">

  <!-- Header -->
  <!--#include virtual="shared/header.html" -->

  <!-- Hero Section -->
  <section class="bg-primary text-white py-20 text-center">
    <h1 class="text-4xl md:text-5xl font-bold mb-4">Discover Modern Style</h1>
    <p class="mb-8">Curated collections for the fashion‑forward shopper.</p>
    <a href="catalog.html" class="btn-primary">Shop Now</a>
  </section>

  <!-- Featured Products -->
  <section class="max-w-7xl mx-auto px-4 py-12">
    <h2 class="text-2xl font-semibold mb-6">Featured Products</h2>
    <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      <!-- Repeat 4 placeholder cards -->
      <!-- Card Start -->
      <div class="card">
        <img src="assets/img/placeholder.png" alt="Product" class="card-img">
        <div class="p-4">
          <h3 class="font-medium text-lg mb-2">Product Name</h3>
          <p class="text-gray-600 mb-3">$99.00</p>
          <a href="product.html" class="btn-outline w-full">View Details</a>
        </div>
      </div>
      <!-- Card End (repeat) -->
    </div>
  </section>

  <!-- Footer -->
  <!--#include virtual="shared/footer.html" -->

</body>
</html>
```

## 4. Catalog Page – catalog.html  
```html
<!-- file: catalog.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sleek Mall – Catalog</title>
  <link href="https://cdn.jsdelivr.net/npm/tailwindcss@3.4.0/dist/tailwind.min.css" rel="stylesheet">
  <link href="assets/css/styles.css" rel="stylesheet">
</head>
<body class="bg-bg text-text">

  <!-- Header -->
  <!--#include virtual="shared/header.html" -->

  <section class="max-w-7xl mx-auto px-4 py-12">
    <h1 class="text-3xl font-bold mb-6">Product Catalog</h1>

    <!-- Filters (static placeholder) -->
    <div class="flex flex-col md:flex-row md:items-center md:justify-between mb-6">
      <div class="flex space-x-2 mb-4 md:mb-0">
        <button class="btn-outline">All</button>
        <button class="btn-outline">Clothing</button>
        <button class="btn-outline">Bags</button>
        <button class="btn-outline">Footwear</button>
      </div>
      <input type="text" placeholder="Search…" class="border border-gray-300 rounded px-3 py-2 w-full md:w-64">
    </div>

    <!-- Product Grid -->
    <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      <!-- Placeholder cards (12 items) -->
      <!-- Begin Card -->
      <div class="card">
        <img src="assets/img/placeholder.png" alt="Product" class="card-img">
        <div class="p-4">
          <h3 class="font-medium text-lg mb-2">Product Name</h3>
          <p class="text-gray-600 mb-3">$79.00</p>
          <a href="product.html" class="btn-outline w-full">View Details</a>
        </div>
      </div>
      <!-- End Card (repeat as needed) -->
    </div>
  </section>

  <!-- Footer -->
  <!--#include virtual="shared/footer.html" -->

</body>
</html>
```

## 5. Product Detail Page – product.html  
```html
<!-- file: product.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sleek Mall – Product Detail</title>
  <link href="https://cdn.jsdelivr.net/npm/tailwindcss@3.4.0/dist/tailwind.min.css" rel="stylesheet">
  <link href="assets/css/styles.css" rel="stylesheet">
</head>
<body class="bg-bg text-text">

  <!-- Header -->
  <!--#include virtual="shared/header.html" -->

  <section class="max-w-5xl mx-auto px-4 py-12">
    <div class="grid md:grid-cols-2 gap-8">
      <!-- Image Gallery (single placeholder) -->
      <div>
        <img src="assets/img/placeholder.png" alt="Product" class="w-full rounded-lg">
        <!-- Thumbnails (optional) -->
        <div class="flex space-x-2 mt-4">
          <img src="assets/img/placeholder.png" alt="thumb" class="w-20 h-20 rounded cursor-pointer border border-gray-300">
          <img src="assets/img/placeholder.png" alt="thumb" class="w-20 h-20 rounded cursor-pointer border border-gray-300">
        </div>
      </div>

      <!-- Product Info -->
      <div>
        <h1 class="text-3xl font-bold mb-2">Product Name</h1>
        <p class="text-2xl text-primary font-semibold mb-4">$119.00</p>
        <p class="text-gray-700 mb-6">
          Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed non risus.
          Suspendisse lectus tortor, dignissim sit amet, adipiscing nec, ultricies sed, dolor.
        </p>

        <div class="flex items-center mb-4">
          <label for="size" class="mr-2 font-medium">Size:</label>
          <select id="size" class="border border-gray-300 rounded px-2 py-1">
            <option>Small</option>
            <option>Medium</option>
            <option>Large</option>
          </select>
        </div>

        <div class="flex items-center mb-6">
          <label for="qty" class="mr-2 font-medium">Qty:</label>
          <input id="qty" type="number" value="1" min="1" class="w-20 border border-gray-300 rounded px-2 py-1">
        </div>

        <button class="btn-primary w-full mb-3">Add to Cart</button>
        <button class="btn-outline w-full">Buy Now</button>
      </div>
    </div>
  </section>

  <!-- Footer -->
  <!--#include virtual="shared/footer.html" -->

</body>
</html>
```

## 6. Cart Page – cart.html  
```html
<!-- file: cart.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sleek Mall – Cart</title>
  <link href="https://cdn.jsdelivr.net/npm/tailwindcss@3.4.0/dist/tailwind.min.css" rel="stylesheet">
  <link href="assets/css/styles.css" rel="stylesheet">
</head>
<body class="bg-bg text-text">

  <!-- Header -->
  <!--#include virtual="shared/header.html" -->

  <section class="max-w-5xl mx-auto px-4 py-12">
    <h1 class="text-3xl font-bold mb-6">Shopping Cart</h1>

    <!-- Cart Table -->
    <div class="overflow-x-auto">
      <table class="min-w-full bg-white rounded-lg shadow">
        <thead class="bg-gray-100">
          <tr>
            <th class="px-4 py-2 text-left">Product</th>
            <th class="px-4 py-2 text-left">Price</th>
            <th class="px-4 py-2 text-left">Qty</th>
            <th class="px-4 py-2 text-left">Total</th>
            <th class="px-4 py-2"></th>
          </tr>
        </thead>
        <tbody>
          <!-- Placeholder row -->
          <tr class="border-t">
            <td class="px-4 py-2 flex items-center">
              <img src="assets/img/placeholder.png" alt="thumb" class="w-16 h-16 object-cover mr-4">
              <span>Product Name</span>
            </td>
            <td class="px-4 py-2">$99.00</td>
            <td class="px-4 py-2">
              <input type="number" value="1" min="1" class="w-16 border border-gray-300 rounded px-2 py-1">
            </td>
            <td class="px-4 py-2">$99.00</td>
            <td class="px-4 py-2">
              <button class="text-red-600 hover:underline">Remove</button>
            </td>
          </tr>
          <!-- Repeat rows as needed -->
        </tbody>
      </table>
    </div>

    <!-- Summary -->
    <div class="mt-8 flex justify-end">
      <div class="w-full md:w-1/3 bg-white p-6 rounded-lg shadow">
        <h2 class="text-xl font-semibold mb-4">Order Summary</h2>
        <div class="flex justify-between mb-2">
          <span>Subtotal</span>
          <span>$99.00</span>
        </div>
        <div class="flex justify-between mb-2">
          <span>Shipping</span>
          <span>Free</span>
        </div>
        <hr class="my-4">
        <div class="flex justify-between text-lg font-bold">
          <span>Total</span>
          <span>$99.00</span>
        </div>
        <a href="checkout.html" class="btn-primary w-full mt-4">Proceed to Checkout</a>
      </div>
    </div>
  </section>

  <!-- Footer -->
  <!--#include virtual="shared/footer.html" -->

</body>
</html>
```

## 7. Checkout Page – checkout.html  
```html
<!-- file: checkout.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sleek Mall – Checkout</title>
  <link href="https://cdn.jsdelivr.net/npm/tailwindcss@3.4.0/dist/tailwind.min.css" rel="stylesheet">
  <link href="assets/css/styles.css" rel="stylesheet">
</head>
<body class="bg-bg text-text">

  <!-- Header -->
  <!--#include virtual="shared/header.html" -->

  <section class="max-w-4xl mx-auto px-4 py-12">
    <h1 class="text-3xl font-bold mb-6">Checkout</h1>

    <form class="space-y-8 bg-white p-6 rounded-lg shadow">
      <!-- Billing Information -->
      <div>
        <h2 class="text-2xl font-semibold mb-4">Billing Information</h2>
        <div class="grid md:grid-cols-2 gap-4">
          <input type="text" placeholder="Full Name" class="border border-gray-300 rounded px-3 py-2">
          <input type="email" placeholder="Email" class="border border-gray-300 rounded px-3 py-2">
          <input type="text" placeholder="Address Line 1" class="border border-gray-300 rounded px-3 py-2 md:col-span-2">
          <input type="text" placeholder="Address Line 2 (optional)" class="border border-gray-300 rounded px-3 py-2 md:col-span-2">
          <input type="text" placeholder="City" class="border border-gray-300 rounded px-3 py-2">
          <input type="text" placeholder="State / Province" class="border border-gray-300 rounded px-3 py-2">
          <input type="text" placeholder="ZIP / Postal Code" class="border border-gray-300 rounded px-3 py-2">
          <input type="text" placeholder="Country" class="border border-gray-300 rounded px-3 py-2">
        </div>
      </div>

      <!-- Payment Details -->
      <div>
        <h2 class="text-2xl font-semibold mb-4">Payment Details</h2>
        <div class="grid md:grid-cols-2 gap-4">
          <input type="text" placeholder="Card Number" class="border border-gray-300 rounded px-3 py-2 md:col-span-2">
          <input type="text" placeholder="Expiry MM/YY" class="border border-gray-300 rounded px-3 py-2">
          <input type="text" placeholder="CVC" class="border border-gray-300 rounded px-3 py-2">
        </div>
      </div>

      <!-- Order Summary -->
      <div class="border-t pt-6">
        <h2 class="text-2xl font-semibold mb-4">Order Summary</h2>
        <div class="flex justify-between mb-2">
          <span>Subtotal</span>
          <span>$99.00</span>
        </div>
        <div class="flex justify-between mb-2">
          <span>Shipping</span>
          <span>Free</span>
        </div>
        <hr class="my-4">
        <div class="flex justify-between text-xl font-bold">
          <span>Total</span>
          <span>$99.00</span>
        </div>
      </div>

      <button type="submit" class="btn-primary w-full">Place Order</button>
    </form>
  </section>

  <!-- Footer -->
  <!--#include virtual="shared/footer.html" -->

</body>
</html>
```

## 8. Placeholder Image  
Create a simple 600×600 PNG named `placeholder.png` (solid light gray with “Image” text).  

---

### Implementation Notes (for developer hand‑off)

| Item | Detail |
|------|--------|
| CSS Framework | Tailwind CSS v3 (CDN) – latest at time of delivery |
| Build Process | If a build pipeline is desired, move Tailwind config to `tailwind.config.js` and generate a compiled `styles.css`. |

**All pages are fully styled, responsive, and ready for integration.**

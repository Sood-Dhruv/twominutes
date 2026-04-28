# ⏱️ TwoMinutes  
## AR Electrical Wall Mapping Project

---

## 📚 Articles
- 🔗 [Project Presentation](https://past-muse-8da.notion.site/AR-Electrical-Wall-Mapping-Project-3029752bae968093a5bbd06f5d572644)  
- 🔗 [Solutions & Limitations](https://past-muse-8da.notion.site/Addressing-the-Project-Limitations-and-Questions-3029752bae96809abe0dc59caff5c2cc?source=copy_link)

---

## 🚀 Overview
A lightweight **browser-based AR prototype** that visualizes **hidden electrical wiring inside walls** using motion sensors and real-time overlays.

The system simulates how augmented reality can improve safety during drilling, renovation, and electrical inspection — without requiring a native AR app.

---

## 🎯 Key Features
- Real-time camera-based AR overlay  
- Motion-tracked spatial wiring placement  
- Multi-layer wiring visualization  
- Optional depth illusion  
- Runs directly in the browser (no install)

---

## ⚙️ How It Works
1. Uses the mobile **camera feed** as background  
2. Tracks **device orientation (gyro + tilt)**  
3. Stores wiring nodes in pseudo world-space  
4. Renders dynamic wiring overlays with parallax motion  

This creates a convincing AR-like experience using only web technologies.

---

## 🛠 Tech Stack
- HTML, CSS, JavaScript  
- Canvas 2D rendering  
- Device Orientation API  
- Vercel (deployment)

---

## 📱 Supported Platforms
- iOS Safari  
- Android Chrome  
- Modern mobile browsers with motion sensors  

---

## ⚠️ Limitations
- No true SLAM tracking (not ARKit-level)  
- Sensor drift over time  
- No real-world depth sensing  

This trade-off enables instant deployment and universal access.

---

## 🔮 Future Improvements
- Native ARKit / ARCore version  
- Persistent spatial anchoring  
- Wiring map export  
- AI-based wall detection  

---

## 👨‍💻 Team
- **Dhruv Sood** — 102315237  
- **Twinkle** — 102315240  

---



This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

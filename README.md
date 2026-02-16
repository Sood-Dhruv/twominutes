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

⭐ If you like the project, consider starring the repo!

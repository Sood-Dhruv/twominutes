# 🧠 WallMapper — Evolution of a Browser-Based AR System  
### From Sensor Fusion → Pure Vision

> Building a real-time AR wall mapping system using **Computer Vision + Web Technologies**

---

## 🚀 Introduction

What if you could **draw wires on a real wall using your phone** — and have them stay perfectly attached as you move?

**WallMapper** is a browser-based Augmented Reality (AR) system that enables:

- Anchor placement in real-world space  
- Wire drawing connected to anchors  
- Export / import of layouts  
- Real-time tracking  

> No ARCore  
> No ARKit  
> Pure Web + OpenCV  

---

## 🧩 Evolution Overview

| Version | Core Approach | Key Idea | Limitation |
|--------|-------------|---------|-----------|
| **V1** | Vision + IMU | Basic AR overlay | Heavy, unstable |
| **V2** | Improved Fusion | Anchor-based tracking | Still hardware dependent |
| **V3** | Pure Vision | Optical flow tracking | Needs texture |

---

## 🏗️ System Architecture Evolution

### 🔹 Version 1 & 2 — Sensor Fusion
Camera → OpenCV → IMU → Sensor Fusion → Rendering


**Goal:** Combine vision + motion sensors

**Reality:**
- IMU drift accumulates over time  
- Sensor noise introduces jitter  
- Calibration becomes inconsistent  

---

### 🔹 Version 3 — Pure Vision System
Camera → OpenCV → Optical Flow → Anchor Tracking → Rendering


**Key Shift:**  
👉 Removed IMU completely  

**Result:**
- More stable tracking  
- Device-independent  
- No calibration required  

---

## 📍 Core Concept — Anchor-Relative World

Instead of storing absolute positions:
rx = wx - anchor.wx
ry = wy - anchor.wy


### Why this is powerful:

- Objects stick naturally to anchors  
- Movement becomes relative, not absolute  
- Drift is minimized  
- No recomputation needed  

> This is the **core breakthrough of the system**

---

## 👁️ Vision Engine (V3)

### 🔹 Feature Detection
- Shi-Tomasi Corner Detection  
- `goodFeaturesToTrack()`

### 🔹 Motion Tracking
- Lucas-Kanade Optical Flow  
- `calcOpticalFlowPyrLK()`

---

### 🔹 Two-Layer Motion Model

| Type | Purpose |
|------|--------|
| Global Flow | Camera movement |
| Local Flow | Anchor correction |

---

## 🔀 Why IMU Was Removed

| Problem | Effect |
|--------|-------|
| Noise spikes | Visual jitter |
| Drift accumulation | Misalignment |
| Device variation | Inconsistent UX |

### ✅ Final Insight:
> Vision alone provides **more stable and consistent tracking**

---

## ⚡ Performance Optimization

### 🧱 Dual Canvas Strategy

| Canvas | Purpose |
|-------|--------|
| Display Canvas | Full-resolution rendering |
| Compute Canvas | Downscaled OpenCV (~480px) |

### Benefits:
- 🚀 Faster processing  
- 🔋 Lower CPU usage  
- 🎯 Maintains visual quality  

---

## 📊 Detailed Comparison

| Feature | Version 1 | Version 2 | Version 3 |
|--------|----------|----------|----------|
| Tracking | Vision + IMU | Improved IMU Fusion | Pure Vision |
| Stability | ⭐⭐ | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| Drift | High | Medium | Low |
| Performance | Heavy | Moderate | Optimized |
| Device Support | Mobile | Mobile + Tablet | All Browsers |
| Calibration | Required | Minimal | None |
| Complexity | High | Higher | Clean |

---

## 📈 Performance Improvements

| Metric | V1 | V2 | V3 |
|------|----|----|----|
| Tracking Stability | Low | Medium | High |
| CPU Load | High | Medium | Low |
| Anchor Retention | ~60% | ~80% | ~90%+ |
| Frame Processing Time | High | Medium | Low |

---

## 📌 Key Innovations

### 🧷 Anchor-Relative Modeling
All objects are stored relative to anchors → **reduces drift**

### 🔄 Optical Flow Tracking
Tracks pixel motion → **no external sensors needed**

### 📦 Export / Import System
Save layouts relative to reference anchor

### 🧲 Smart Snapping
Wires align automatically with detected wall edges

### ⚡ Performance Optimization
Downscaling + memory cleanup → real-time performance

---

## 🧪 Challenges Faced

- Low-texture surfaces → weak feature tracking  
- Fast motion → optical flow breakdown  
- Lighting changes → instability  
- Browser constraints → performance limits  

---

## 🌟 Key Takeaways

- Anchor-relative modeling is the real innovation  
- IMU is not necessary for AR in many cases  
- Computer vision alone can achieve stable AR  
- Browser-based AR is viable with optimization   

---

## 🏁 Conclusion

WallMapper proves:

> **You don’t need IMU for AR — vision alone is enough.**

By combining:
- Computer Vision  
- Optical Flow  
- Anchor-relative modeling  

…it delivers a **lightweight, stable, and scalable AR system** — entirely in the browser.

---



[Published Article](https://past-muse-8da.notion.site/WallMapper-V1-vs-V2-vs-V3-3529752bae968030801afc04468e35f7?source=copy_link)


By:  
Dhruv Sood  
102315237

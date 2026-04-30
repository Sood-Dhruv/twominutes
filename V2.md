# 🧠 Building a Real-Time AR Wall Mapping System in the Browser  
### Computer Vision + IMU Fusion for Stable Anchor-Based Drawing

---

## 🚀 Introduction

What if you could draw wires on a wall using your phone — and have them stay perfectly attached even as you move?

This project implements a **browser-based Augmented Reality (AR) system** that allows users to:

- Place anchors in real-world space  
- Draw wires connected to those anchors  
- Maintain stability using **computer vision + motion sensors**  

Unlike traditional AR systems, this solution uses:
- JavaScript / TypeScript  
- OpenCV (in-browser)  
- Device IMU sensors  

No ARCore. No ARKit. Pure web engineering.

---

## 🧩 System Overview

### Pipeline:
1. Camera Feed  
2. Vision Processing (OpenCV)  
3. IMU Motion Capture  
4. Sensor Fusion  
5. Rendering (Canvas)

---

## 🎯 Core Concept: Anchor-Relative World

Instead of tracking everything globally, the system uses:

👉 **Anchor-relative coordinates**

Each object (like a wire) is defined relative to a nearby anchor.

### Benefits:
- Reduced drift  
- Improved stability  
- Easier transformations  

---

## 📍 Anchor System

Anchors represent stable points in the environment.

### Each Anchor Stores:
- World position `(wx, wy)`
- Label
- Tracking points

### Behavior:
Anchors are continuously updated using:
- Optical flow (vision)
- IMU motion

---

## 🔗 Wire System

Wires are defined relative to anchors:

rx = point.x - anchor.x
ry = point.y - anchor.y

---

## 🔗 Key Insight

When the anchor moves, all connected wires automatically move with it.

### Result:
- Realistic AR attachment  
- No manual recalculation needed  
- Stable visual output  

---

## 👁️ Computer Vision Pipeline

The system uses OpenCV directly in the browser.

### Steps:
1. Convert frame to grayscale  
2. Detect feature points:  
   - `goodFeaturesToTrack()`  
3. Track movement:  
   - `calcOpticalFlowPyrLK()`  

### Why Optical Flow?

Optical flow estimates how pixels move between frames, enabling:

- Motion tracking  
- Feature stability  
- Scene understanding  

---

## 🧠 IMU Motion Model

The IMU provides rotation-based motion estimation.

dx = f * tan(Δγ)  
dy = f * tan(Δβ)

---

## 🔀 Sensor Fusion Strategy

Vision and IMU data are combined dynamically to achieve robust motion tracking.

### Strategy Selection

| Scenario        | Strategy          |
|----------------|------------------|
| Slow motion    | Use vision more  |
| Fast motion    | Use IMU more     |
| Uncertain data | Blend both       |

### Outcome

- Smooth tracking  
- Reduced jitter  
- Improved stability  

---

## 🧱 Wall Detection System

Walls are detected using an edge clustering approach.

### Process

1. Apply **Canny edge detection**
2. Group detected points into:
   - Horizontal bands  
   - Vertical bands  
3. Convert grouped points into line segments  

### Result

- Identifies wall boundaries  
- Enables snapping functionality  

---

## 📌 Smart Snapping

While drawing wires:

- Points automatically **snap to nearby wall segments**
- Ensures better alignment
- Enhances visual realism

---

## 🔄 Handling Device Rotation

Device orientation changes can disrupt coordinate systems.

### Solution

Apply coordinate transformations based on rotation:

| Rotation | Transformation |
|----------|----------------|
| 90°      | (x, y) → (H - y, x) |
| 270°     | (x, y) → (y, W - x) |
| 180°     | (x, y) → (W - x, H - y) |

### Benefit

- Anchors and wires remain correctly aligned  
- No visual distortion after rotation  

---

## ⚡ Performance Optimization

### Dual Canvas Strategy

Two canvases are used for efficiency:

#### 1. Display Canvas
- Full resolution  
- Used for rendering  

#### 2. Compute Canvas
- Downscaled (~480px max)  
- Used for OpenCV processing  

### Benefits

- Faster execution  
- Reduced CPU load  
- Maintains visual quality  

---

## 📦 Session Export & Import

The system supports saving and restoring layouts.

### Export Includes

- Anchors (relative positions)  
- Wires  
- Labels  

### Import Process

- Scene is reconstructed using a reference anchor  

### Advantages

- Shareable layouts  
- Reusable configurations  

---

## 🧪 Challenges Faced

- Optical flow instability in low-texture environments  
- IMU noise and sudden spikes  
- Coordinate mismatches during rotation  
- Maintaining real-time performance in browser  

---

## 🌟 Final Outcome

The system successfully provides:

- Real-time anchor tracking  
- Stable wire drawing  
- Fully browser-based AR  
- No dependency on heavy AR frameworks  

---

## 🚀 Future Improvements

- Depth estimation (true 3D mapping)  
- SLAM integration  
- Multi-user collaboration  
- Persistent world storage  

---

## 🏁 Conclusion

This project demonstrates that advanced AR systems can be built using **pure web technologies** by combining:

- Computer vision  
- Sensor fusion  

It opens the door to **lightweight, accessible AR experiences** without relying on heavy SDKs.  

---  


[Published Article](https://past-muse-8da.notion.site/Building-a-Real-Time-AR-Wall-Mapping-System-in-the-Browser-3519752bae9680cea36fccb36eccbb6a?source=copy_link)  


---  

## Author:  
Twinkle  
102315240

# 🧠 WallMapper — Vision-Based AR Wall Mapping (IMU-Free)

WallMapper is a real-time **Augmented Reality (AR) wall annotation system** that allows users to place anchors and draw wires directly on physical walls — using only computer vision.

> 🚀 No IMU. No calibration. Just pure vision.

---

## ✨ Features

- Anchor-based wall mapping
- Draw wires directly on real-world surfaces
- Optical-flow-based tracking (no IMU)
- Export & import sessions
- Wire labeling & color coding
- Edge warning system
- Works on mobile browsers

---

## 🧠 Core Idea

Instead of storing absolute positions, WallMapper uses:

> **Anchor-relative coordinate system**

This means:
- Everything is stored relative to a reference point
- Layouts remain stable even when camera moves

---

## 🏗️ System Architecture
### Pipeline
Camera → OpenCV → Optical Flow → Anchor Tracking → Wire Rendering → UI

---

## 🎥 Vision Engine (No IMU)

WallMapper uses **pure computer vision** for motion tracking.

### 🔹 Feature Detection

We detect stable points using:

- Shi-Tomasi Corner Detection
________________________________________
🔹 Optical Flow Tracking
Motion is tracked using:
•	Lucas-Kanade Optical Flow 
________________________________________
🔹 Motion Estimation
Two layers:
Type	Purpose
Global Flow	Overall camera motion
Local Flow	Per-anchor correction
________________________________________
📍 Anchor System
Anchors act as fixed reference points in the real world.
Each anchor:
•	Tracks nearby visual features 
•	Moves with the environment 
•	Stores label + position 
type UserAnchor = {
  wx: number;
  wy: number;
  label: string;
};
________________________________________
🔌 Wire System
Wires are stored relative to anchors:
rx = wx - anchor.wx
ry = wy - anchor.wy
Why this is powerful:
•	Wires automatically follow anchors 
•	No drift when camera moves 
•	Layout stays consistent 
________________________________________
💾 Export / Import System
🔹 Export
•	Choose a reference anchor 
•	Save everything relative to it 
{
  "anchors": [...],
  "wires": [...]
}
________________________________________
🔹 Import
1.	User taps real-world reference point 
2.	System reconstructs layout 
wx = refTapX + rx
wy = refTapY + ry
________________________________________
⚠️ Edge Warning System
When anchors approach screen edges:
•	Red glow appears 
•	Prevents tracking loss 
________________________________________
🧩 UI System
Modes
•	Anchor Mode 
•	Wire Mode 
Features
•	Tap to place anchors 
•	Drag to draw wires 
•	Label & color wires 
•	Undo / clear / export / import 
________________________________________
⚡ Performance Optimizations
•	Downscaled processing (max 480px) 
•	Edge detection every 4 frames 
•	Manual OpenCV memory cleanup 
________________________________________
❌ Why We Removed IMU
Traditional AR systems use:
•	Camera + IMU (gyro) 
Problems:
•	Drift 
•	Calibration issues 
•	Device inconsistency 
✅ Our Solution:
•	Pure vision-based tracking 
•	More stable and portable 
________________________________________
🚀 Advantages
•	No hardware dependency 
•	Works on any modern device 
•	Stable tracking 
•	Real-time performance 
•	Clean architecture 
________________________________________
⚠️ Limitations
•	Needs textured surfaces 
•	Low light reduces accuracy 
•	Fast motion may break tracking 
________________________________________
🔮 Future Improvements
•	3D mapping (SLAM) 
•	Depth estimation 
•	Multi-anchor clustering 
•	Cloud sync 
________________________________________
🏁 Conclusion
WallMapper proves that:
You don’t need IMU for AR — vision alone is enough.
With anchor-relative modeling and optical flow tracking, it delivers a lightweight, stable, and practical AR system.
________________________________________
[Published Article](https://past-muse-8da.notion.site/WallMapper-V3-Vision-Based-AR-Wall-Mapping-IMU-Free-3519752bae96809ba9bad2633265695f?source=copy_link)
________________________________________
👨‍💻 Author  
Twinkle  
102315240

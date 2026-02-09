# twominutes
AR Electrical Wall Mapping Project

__Articles:__  
[Presentation](https://past-muse-8da.notion.site/AR-Electrical-Wall-Mapping-Project-3029752bae968093a5bbd06f5d572644)  
[Solutions](https://past-muse-8da.notion.site/Addressing-the-Project-Limitations-and-Questions-3029752bae96809abe0dc59caff5c2cc?source=copy_link)


__1. Project Overview__


This project uses Augmented Reality (AR) to visualize hidden electrical wiring inside walls. By pointing a mobile device at a wall, users can see an overlaid digital representation of electrical paths, switches, and sockets. The goal is to improve safety, avoid accidental drilling into live wires, and demonstrate a practical AR use case using simple and accessible tools.

__2. Project Flow (Step-by-Step)__

Step 1: Wall Detection

The AR app detects a flat wall surface using the device camera.

Plane detection is used to understand where the wall exists in real space.

Step 2: Reference Placement

A reference point (tap on screen or marker) is used to fix the position of the electrical map.

This ensures the wiring overlay stays stable on the wall.

Step 3: Electrical Mapping Overlay

Predefined electrical wiring paths are loaded (stored as simple coordinates or models).

These paths are rendered as 3D lines on top of the detected wall.

Step 4: User Interaction

Users can toggle visibility of wiring.

Different colors indicate different electrical paths (live wire, switch line, socket line).

Step 5: Visualization & Safety Use Case

The user can visually inspect wiring locations before drilling or making changes.

The app demonstrates how AR can reveal hidden infrastructure.

__3. Tech Stack (Simple & Beginner-Friendly)__

Frontend / AR Layer

Unity – Game engine used to build the AR application.

AR Foundation – To handle AR features like plane detection and tracking.

AR Platform

ARCore (Android) or ARKit (iOS) – For camera tracking and surface detection.

Data Handling

JSON Files – To store predefined electrical wiring coordinates and metadata.

Programming Language

C# – Used in Unity for scripting logic and interactions.

Tools

Unity Hub – Project management.

Android Studio / Xcode – For building and testing on devices.

The tech stack is intentionally kept simple to ensure fast development, easy learning, and smooth execution within a student project timeline.

__Team members:__

Dhruv Sood 102315237

Twinkle    102315240

# __⏱️ TwoMinutes__  
## __AR Electrical Wall Mapping Project__



## __Articles__
- 🔗 __[Project Presentation](https://past-muse-8da.notion.site/AR-Electrical-Wall-Mapping-Project-3029752bae968093a5bbd06f5d572644)__  
- 🔗 __[Solutions & Limitations](https://past-muse-8da.notion.site/Addressing-the-Project-Limitations-and-Questions-3029752bae96809abe0dc59caff5c2cc?source=copy_link)__



## __1. Project Overview__

This project uses __Augmented Reality (AR)__ to visualize __hidden electrical wiring inside walls__.

By pointing a mobile device at a wall, users can see a __digital overlay__ representing:
- __Electrical wiring paths__  
- __Switch connections__  
- __Socket placements__  

### __Objective__
- Improve __safety__  
- Prevent __accidental drilling into live wires__  
- Demonstrate a __practical and real-world AR use case__ using simple and accessible tools  



## __2. Project Flow (Step-by-Step)__

### __Step 1: Wall Detection__
- The AR app detects a __flat wall surface__ using the device camera  
- __Plane detection__ is used to understand where the wall exists in real space  



### __Step 2: Reference Placement__
- A __reference point__ (tap on screen or marker) is used to fix the position of the electrical map  
- This ensures the wiring overlay stays __stable and aligned__ on the wall  



### __Step 3: Electrical Mapping Overlay__
- __Predefined electrical wiring paths__ are loaded  
- Data is stored as __simple coordinates or 3D models__  
- These paths are rendered as __3D lines__ on top of the detected wall  



### __Step 4: User Interaction__
- Users can __toggle visibility of wiring__  
- __Color coding__ is used to indicate different electrical paths:
  - 🔴 __Live wire__  
  - 🔵 __Switch line__  
  - 🟢 __Socket line__  



### __Step 5: Visualization & Safety Use Case__
- Users can __visually inspect wiring locations__ before drilling or making changes  
- The app demonstrates how AR can __reveal hidden infrastructure__  



## __3. Tech Stack (Simple & Beginner-Friendly)__

### __Frontend / AR Layer__
- __Unity__ – Game engine used to build the AR application  
- __AR Foundation__ – Handles AR features like plane detection and tracking  



### __AR Platform__
- __ARCore__ (Android)  
- __ARKit__ (iOS)  



### __Data Handling__
- __JSON Files__ – Store predefined electrical wiring coordinates and metadata  



### __Programming Language__
- __C#__ – Used in Unity for scripting logic and interactions  



### __Tools__
- __Unity Hub__ – Project management  
- __Android Studio / Xcode__ – Building and testing on devices  

> __The tech stack is intentionally kept simple to ensure fast development, easy learning, and smooth execution within a student project timeline.__



## __Team Members__

- __Dhruv Sood__ — `102315237`  
- __Twinkle__ — `102315240`

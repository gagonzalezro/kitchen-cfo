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

---

## 📋 System Architecture & Diagrams

### Tech Stack Overview

- **Frontend**: Next.js 16, React 19, TypeScript
- **Backend**: Next.js API Routes & Server Actions  
- **Database**: PostgreSQL (Neon) with Prisma ORM
- **UI Framework**: shadcn/ui, Tailwind CSS, Recharts
- **AI**: Anthropic SDK for intelligent insights
- **Email**: Resend for notifications

### Architecture Diagram

```puml
@startuml Kitchen-CFO-Architecture
title Kitchen CFO - Next.js System Architecture

package "Frontend - React Components" #E8F4F8 {
    component "Pages" as Pages {
        component "/dashboard"
        component "/orders" 
        component "/inventory"
        component "/reports"
    }
    component "shadcn/ui Components" as UI {
        component "Tables & Charts"
        component "Forms & Modals"
    }
}

package "Server Layer - Next.js" #FFF4E6 {
    component "API Routes" as APIRoutes
    component "Middleware" as MW
    component "Server Actions" as SA
}

package "Business Logic" #E8F5E9 {
    component "OrderService"
    component "InventoryService"  
    component "AIService"
    component "ReportService"
}

package "Data Access" #F3E5F5 {
    component "Prisma Client" as Prisma
}

database "PostgreSQL\n(Neon)" as DB

package "External APIs" #FFEBEE {
    component "Anthropic API"
    component "Resend Email"
}

Pages --> APIRoutes
APIRoutes --> MW
MW --> OrderService
OrderService --> Prisma
Prisma --> DB

@enduml
```

### Domain Model Diagram

```puml
@startuml Kitchen-CFO-Domain
title Kitchen CFO - Domain Model

package "Prisma Models" {
    class User {
        id: String
        email: String
        role: UserRole
    }

    class Restaurant {
        id: String
        name: String
        cuisine: String
    }

    class Order {
        id: String
        status: OrderStatus
        totalPrice: Decimal
    }

    class Inventory {
        id: String
        itemName: String
        quantity: Int
    }
}

package "Services" {
    class OrderService {
        +createOrder(data): Order
        +updateStatus(id): Order
    }

    class InventoryService {
        +getInventory(): Inventory[]
        +predictDemand(): Prediction
    }
}

User "many" --> "1" Restaurant
Restaurant "1" --> "many" Order
Restaurant "1" --> "many" Inventory
OrderService --> Order
InventoryService --> Inventory

@enduml
```

### Generating Diagrams with PlantUML

#### Step 1: Download PlantUML
Download from: https://plantuml.com/download

#### Step 2: Create Diagram Files
Create `diagrams/architecture.puml` and `diagrams/classes.puml`

#### Step 3: Generate Images

```bash
# Generate PNG
java -jar plantuml.jar -Tpng diagrams/architecture.puml

# Generate SVG
java -jar plantuml.jar -Tsvg diagrams/architecture.puml

# Generate all formats
java -jar plantuml.jar -Tpng -Tsvg diagrams/*.puml

# High resolution (2x)
java -jar plantuml.jar -Tpng -r 2 diagrams/*.puml

# Using npm scripts
npm run diagrams:generate
```

**Output**: Generated `.png` and `.svg` files in `diagrams/` folder

**Online View**: https://www.plantuml.com/plantuml/uml/


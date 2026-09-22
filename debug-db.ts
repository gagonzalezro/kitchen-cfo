import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const restaurants = await prisma.restaurant.findMany({ select: { id: true, name: true } });
  console.log('Restaurants:', restaurants);
  
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  console.log('Users:', users);
  
  const userRestaurants = await prisma.userRestaurant.findMany({ select: { userId: true, restaurantId: true, role: true } });
  console.log('UserRestaurants:', userRestaurants);
  
  await prisma.$disconnect();
}

main().catch(console.error);
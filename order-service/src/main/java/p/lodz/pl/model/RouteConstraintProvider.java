package p.lodz.pl.model;

import ai.timefold.solver.core.api.score.buildin.hardsoftlong.HardSoftLongScore;
import ai.timefold.solver.core.api.score.stream.Constraint;
import ai.timefold.solver.core.api.score.stream.ConstraintFactory;
import ai.timefold.solver.core.api.score.stream.ConstraintProvider;
import p.lodz.pl.service.DailyRouteScheduler;
import p.lodz.pl.util.Util;

import java.util.List;

public class RouteConstraintProvider implements ConstraintProvider {

    @Override
    public Constraint[] defineConstraints(ConstraintFactory factory) {
        return new Constraint[]{
                minimizeTotalDistance(factory),
                vehicleCapacity(factory),
                workTimeLimit(factory),
                balanceCourierLoad(factory),
                rewardAssignedStops(factory)
        };
    }

    private Constraint minimizeTotalDistance(ConstraintFactory factory) {
        return factory.forEach(Route.class)
                .filter(route -> route.stops != null && !route.stops.isEmpty())
                .penalize(HardSoftLongScore.ONE_SOFT, route -> Math.toIntExact((long) calculateDistanceForRoute(route)))
                .asConstraint("Minimize Total Distance");
    }

    private Constraint vehicleCapacity(ConstraintFactory factory) {
        return factory.forEach(Route.class)
                .filter(route -> route.stops != null && route.maxCargoCapacity != null)
                .filter(route -> calculatePeakLoad(route) > route.maxCargoCapacity)
                .penalize(HardSoftLongScore.ONE_HARD, route -> Math.toIntExact((long) Math.ceil(calculatePeakLoad(route) - route.maxCargoCapacity)))
                .asConstraint("Vehicle Capacity Exceeded");
    }

    private Constraint workTimeLimit(ConstraintFactory factory) {
        return factory.forEach(Route.class)
                .filter(route -> route.stops != null && !route.stops.isEmpty())
                .filter(route -> calculateRouteDuration(route) > 480L)
                .penalize(HardSoftLongScore.ONE_HARD, route -> Math.toIntExact(calculateRouteDuration(route) - 480L))
                .asConstraint("Work Time Exceeded");
    }

    private Constraint balanceCourierLoad(ConstraintFactory factory) {
        return factory.forEach(Route.class)
                .filter(route -> route.stops != null && !route.stops.isEmpty())
                .penalize(HardSoftLongScore.ofSoft(10L), route -> Math.toIntExact((long) route.stops.size() * route.stops.size()))
                .asConstraint("Balance Courier Load");
    }

    private Constraint rewardAssignedStops(ConstraintFactory factory) {
        return factory.forEach(Route.class)
                .flattenLast(route -> route.stops)
                .reward(HardSoftLongScore.ofSoft(1_000_000_000L))
                .asConstraint("Reward Assigned Stop");
    }

    private long calculateRouteDuration(Route route) {
        int totalDistanceMeters = calculateDistanceForRoute(route);
        int totalServiceTimeMin = route.stops.size() * 10;
        double totalTravelTimeMin = (totalDistanceMeters / 1000.0) * 2.0;
        return (long) Math.ceil(totalTravelTimeMin + totalServiceTimeMin);
    }

    private double calculatePeakLoad(Route route) {
        double currentLoad = 0.0;
        double peakLoad = 0.0;
        for (RouteStop stop : route.stops) {
            if (stop.order != null && stop.order.weight != null && DailyRouteScheduler.isDelivery(stop.order)) {
                currentLoad += stop.order.weight.doubleValue();
            }
        }
        peakLoad = currentLoad;
        for (RouteStop stop : route.stops) {
            if (stop.order != null && stop.order.weight != null) {
                double weight = stop.order.weight.doubleValue();
                if (DailyRouteScheduler.isDelivery(stop.order)) currentLoad -= weight;
                else { currentLoad += weight; if (currentLoad > peakLoad) peakLoad = currentLoad; }
            }
        }
        return peakLoad;
    }

    private int calculateDistanceForRoute(Route route) {
        int totalDistance = 0;
        List<RouteStop> stops = route.stops;
        if (stops == null || stops.isEmpty()) return 0;
        Location depot = DailyRouteScheduler.createDepotLocation();
        Location firstLoc = DailyRouteScheduler.getTargetLocation(stops.getFirst().order);
        if (firstLoc != null) totalDistance += Util.calculateDistance(depot, firstLoc);
        for (int i = 0; i < stops.size() - 1; i++) {
            if (stops.get(i).order != null && stops.get(i + 1).order != null) {
                Location loc1 = DailyRouteScheduler.getTargetLocation(stops.get(i).order);
                Location loc2 = DailyRouteScheduler.getTargetLocation(stops.get(i + 1).order);
                if (loc1 != null && loc2 != null) totalDistance += Util.calculateDistance(loc1, loc2);
            }
        }
        Location lastLoc = DailyRouteScheduler.getTargetLocation(stops.getLast().order);
        if (lastLoc != null) totalDistance += Util.calculateDistance(lastLoc, depot);
        return totalDistance;
    }
}
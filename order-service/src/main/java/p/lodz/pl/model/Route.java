package p.lodz.pl.model;

import ai.timefold.solver.core.api.domain.entity.PlanningEntity;
import ai.timefold.solver.core.api.domain.variable.PlanningListVariable;
import jakarta.persistence.*;
import p.lodz.pl.model.enums.RouteStatus;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "routes")
@PlanningEntity
public class Route extends ControlledEntity {

    @Column(name = "courier_id")
    public UUID courierId;

    @Column(name = "transport_id")
    public UUID transportId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    public RouteStatus status = RouteStatus.PENDING;

    @Column(name = "total_distance_km")
    public BigDecimal totalDistanceKm;

    @Column(name = "estimated_duration_min")
    public Integer estimatedDurationMin;

    @PlanningListVariable(
            valueRangeProviderRefs = "stopRange",
            allowsUnassignedValues = true
    )
    @OneToMany(
            mappedBy = "route",
            cascade = CascadeType.ALL,
            orphanRemoval = true
    )
    public List<RouteStop> stops = new ArrayList<>();

    @Transient
    public Double maxCargoCapacity;

    public void addStop(RouteStop stop) {
        if (stop == null) {
            return;
        }
        if (!stops.contains(stop)) {
            stops.add(stop);
        }
        stop.route = this;
    }

    public void removeStop(RouteStop stop) {
        if (stop == null) {
            return;
        }
        stops.remove(stop);
        stop.route = null;
    }

    public void clearStops() {
        for (RouteStop stop : new ArrayList<>(stops)) {
            removeStop(stop);
        }
    }
}